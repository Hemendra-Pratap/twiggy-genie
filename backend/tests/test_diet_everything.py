"""Regression tests for the 'everything' dietary preference and allergen guardrails."""

from __future__ import annotations

import uuid
from fastapi import HTTPException
from fastapi.testclient import TestClient
import pytest

from app.agent.orchestrator import build_system_prompt
from app.models.conversation import Conversation
from app.models.dish import Dish
from app.models.user import User, UserProfile
from app.services.guardrails import validate_dish_against_profile


@pytest.mark.parametrize(
    "diet,veg_type,jain_friendly,should_pass",
    [
        ("veg", "veg", False, True),
        ("veg", "nonveg", False, False),
        ("jain", "veg", True, True),
        ("jain", "veg", False, False),
        ("eggetarian", "egg", False, True),
        ("eggetarian", "nonveg", False, False),
        ("nonveg", "nonveg", False, True),
        ("everything", "veg", True, True),
        ("everything", "veg", False, True),
        ("everything", "egg", False, True),
        ("everything", "nonveg", False, True),
    ],
)
def test_dietary_guardrails_all_preferences(
    diet: str, veg_type: str, jain_friendly: bool, should_pass: bool
) -> None:
    dish = Dish(
        id="D9999",
        restaurant_id="R001",
        name="Test Dish",
        veg_type=veg_type,
        jain_friendly=jain_friendly,
        spice_level=1,
        allergens=[],
        price=200,
        prep_minutes=15,
        rating=4.5,
    )
    profile = UserProfile(dietary_preference=diet, allergens=[])
    if should_pass:
        validate_dish_against_profile(dish, profile)
    else:
        with pytest.raises(HTTPException) as exc:
            validate_dish_against_profile(dish, profile)
        assert exc.value.status_code == 400


def test_everything_still_enforces_allergen_restrictions() -> None:
    dish = Dish(
        id="D9998",
        restaurant_id="R001",
        name="Peanut Curry",
        veg_type="nonveg",
        jain_friendly=False,
        spice_level=2,
        allergens=["peanuts"],
        price=300,
        prep_minutes=20,
        rating=4.4,
    )
    profile = UserProfile(dietary_preference="everything", allergens=["peanuts"])
    with pytest.raises(HTTPException) as exc:
        validate_dish_against_profile(dish, profile)
    assert exc.value.status_code == 400
    assert "peanut" in exc.value.detail.lower()


def test_everything_profile_persistence_eval_token_and_genie_prompt(
    client: TestClient,
) -> None:
    email = f"everything_{uuid.uuid4().hex[:8]}@example.com"
    password = "StrongPassword123!"

    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "city": "Bengaluru",
            "dietary_preference": "everything",
            "allergens": ["peanuts"],
            "default_budget": 600,
        },
    )
    assert reg.status_code == 201

    login1 = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert login1.status_code == 200
    hdrs1 = {"Authorization": f"Bearer {login1.json()['access_token']}"}
    me1 = client.get("/api/v1/users/me", headers=hdrs1).json()
    assert me1["profile"]["dietary_preference"] == "everything"

    # Re-login persists preference
    login2 = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    hdrs2 = {"Authorization": f"Bearer {login2.json()['access_token']}"}
    me2 = client.get("/api/v1/users/me", headers=hdrs2).json()
    assert me2["profile"]["dietary_preference"] == "everything"
    assert me2["profile"]["allergens"] == ["peanuts"]

    # Eval token accepts everything
    ev = client.post(
        "/api/eval/token",
        json={"diet": "everything", "allergens": ["peanuts"], "city": "Bengaluru", "budget": 500},
    )
    assert ev.status_code == 200
    assert "token" in ev.json()

    # Genie system prompt receives everything distinctly from unspecified
    user = User(email=email, password_hash="x", is_active=True)
    user.profile = UserProfile(
        dietary_preference="everything",
        allergens=["peanuts"],
        city="Bengaluru",
        default_budget=600,
    )
    conv = Conversation(user_id=user.id, title="Test")
    prompt = build_system_prompt(user, conv)
    assert "diet=everything" in prompt
    assert "allergens=['peanuts']" in prompt
