"""Pydantic v2 schemas for Genie AI Agent conversations and messages."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class CreateConversationRequest(BaseModel):
    title: str = Field(default="New Order Chat", min_length=1, max_length=255)


class SendMessageRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class ConversationMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    role: str
    content: str
    tool_calls: list[dict[str, Any]] | None = None
    created_at: datetime


class ConversationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    confirmation_state: str
    requires_high_value_ack: bool
    created_at: datetime
    updated_at: datetime


class ConversationDetailResponse(ConversationResponse):
    messages: list[ConversationMessageResponse] = Field(default_factory=list)


class AgentTurnResponse(BaseModel):
    conversation_id: uuid.UUID
    confirmation_state: str
    reply: str
    tool_calls: list[dict[str, Any]] = Field(default_factory=list)

