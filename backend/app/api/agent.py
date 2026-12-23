"""Genie AI Agent conversation and SSE streaming endpoints (/api/v1/agent)."""

from __future__ import annotations

import json
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from sqlalchemy.orm.exc import StaleDataError

from app.agent.fallback_providers import build_llm_provider
from app.agent.llm_provider import LLMConfigurationError, LLMProvider
from app.agent.mcp_bridge import MCPClientBridge
from app.agent.orchestrator import AgentOrchestrator
from app.api.deps import bearer_scheme, extract_request_token, get_current_user
from app.core.rate_limit import rate_limit_dependency
from app.database.session import get_db
from app.models.conversation import Conversation
from app.models.user import User
from app.schemas.agent import (
    AgentTurnResponse,
    ConversationDetailResponse,
    ConversationResponse,
    CreateConversationRequest,
    SendMessageRequest,
)

router = APIRouter(prefix="/agent", tags=["agent"])


def get_llm_provider() -> LLMProvider:
    """Dependency returning the configured LLMProvider (overridable in tests)."""
    try:
        return build_llm_provider()
    except LLMConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


def _get_user_conversation(
    db: Session, user: User, conversation_id: uuid.UUID
) -> Conversation:
    stmt = (
        select(Conversation)
        .options(joinedload(Conversation.messages))
        .where(Conversation.id == conversation_id, Conversation.user_id == user.id)
    )
    conv = db.scalar(stmt)
    if conv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )
    return conv


@router.post(
    "/conversations",
    response_model=ConversationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_conversation(
    payload: CreateConversationRequest = CreateConversationRequest(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationResponse:
    conv = Conversation(user_id=current_user.id, title=payload.title)
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return ConversationResponse.model_validate(conv)


@router.get("/conversations", response_model=list[ConversationResponse])
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ConversationResponse]:
    stmt = (
        select(Conversation)
        .where(Conversation.user_id == current_user.id)
        .order_by(Conversation.updated_at.desc())
    )
    rows = list(db.scalars(stmt).all())
    return [ConversationResponse.model_validate(c) for c in rows]


@router.get(
    "/conversations/{conversation_id}",
    response_model=ConversationDetailResponse,
)
def get_conversation(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationDetailResponse:
    conv = _get_user_conversation(db, current_user, conversation_id)
    return ConversationDetailResponse.model_validate(conv)


@router.patch(
    "/conversations/{conversation_id}",
    response_model=ConversationResponse,
)
def rename_conversation(
    conversation_id: uuid.UUID,
    payload: CreateConversationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationResponse:
    conv = _get_user_conversation(db, current_user, conversation_id)
    conv.title = payload.title.strip() or "New Order Chat"
    db.commit()
    db.refresh(conv)
    return ConversationResponse.model_validate(conv)


@router.delete(
    "/conversations/{conversation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_conversation(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    stmt = select(Conversation).where(
        Conversation.id == conversation_id,
        Conversation.user_id == current_user.id,
    )
    conv = db.scalar(stmt)
    if conv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )
    try:
        db.delete(conv)
        db.commit()
    except StaleDataError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        ) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=AgentTurnResponse,
    dependencies=[Depends(rate_limit_dependency("agent_msg", "rate_limit_ai_per_minute"))],
)
def send_message(
    conversation_id: uuid.UUID,
    payload: SendMessageRequest,
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    llm: LLMProvider = Depends(get_llm_provider),
) -> AgentTurnResponse:
    conv = _get_user_conversation(db, current_user, conversation_id)
    token = extract_request_token(request, credentials) or ""
    orchestrator = AgentOrchestrator(
        db=db,
        llm=llm,
        mcp_bridge=MCPClientBridge(asgi_app=request.app),
    )
    reply = ""
    tool_calls = []
    for ev in orchestrator.stream_turn(
        user=current_user,
        user_token=token,
        conversation=conv,
        user_message=payload.message,
    ):
        if ev["event"] == "tool_result":
            tool_calls.append(ev["data"])
        elif ev["event"] == "message_complete":
            reply = ev["data"]["text"]
        elif ev["event"] == "error":
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=ev["data"]["detail"],
            )
    return AgentTurnResponse(
        conversation_id=conv.id,
        confirmation_state=conv.confirmation_state,
        reply=reply,
        tool_calls=tool_calls,
    )


@router.post(
    "/conversations/{conversation_id}/stream",
    dependencies=[Depends(rate_limit_dependency("agent_stream", "rate_limit_ai_per_minute"))],
)
def stream_message(
    conversation_id: uuid.UUID,
    payload: SendMessageRequest,
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    llm: LLMProvider = Depends(get_llm_provider),
) -> StreamingResponse:
    conv = _get_user_conversation(db, current_user, conversation_id)
    token = extract_request_token(request, credentials) or ""
    orchestrator = AgentOrchestrator(
        db=db,
        llm=llm,
        mcp_bridge=MCPClientBridge(asgi_app=request.app),
    )

    def _event_generator():
        for ev in orchestrator.stream_turn(
            user=current_user,
            user_token=token,
            conversation=conv,
            user_message=payload.message,
        ):
            yield f"event: {ev['event']}\ndata: {json.dumps(ev['data'])}\n\n"

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )

