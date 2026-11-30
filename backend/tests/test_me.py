from fastapi.testclient import TestClient

WEEK = {"mon": 45, "tue": 45, "wed": 60, "thu": 45, "fri": 30, "sat": 90, "sun": 0}


def _onboarding(**overrides) -> dict:
    return {
        "name": "Sam",
        "timezone": "Europe/London",
        "availability": WEEK,
        "best_time_of_day": "evening",
        "goals": [{"title": "Learn SQL", "category": "learning"}],
    } | overrides


def test_new_user_is_not_onboarded(client: TestClient) -> None:
    me = client.get("/api/me").json()

    assert me["onboarded"] is False
    assert me["onboarded_at"] is None
    assert me["availability"] == {}


def test_onboarding_saves_profile_and_goals(client: TestClient) -> None:
    body = _onboarding(
        goals=[
            {"title": "Learn SQL", "category": "learning"},
            {"title": "Run a 5K", "category": "fitness"},
        ]
    )
    response = client.post("/api/me/onboarding", json=body)

    assert response.status_code == 200, response.text
    me = response.json()
    assert me["onboarded"] is True
    assert me["name"] == "Sam"
    assert me["timezone"] == "Europe/London"
    assert me["best_time_of_day"] == "evening"
    assert me["availability"] == WEEK
    assert list(me["availability"]) == ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]

    titles = {g["title"] for g in client.get("/api/goals").json()}
    assert titles == {"Learn SQL", "Run a 5K"}
    assert client.get("/api/me").json()["onboarded"] is True


def test_onboarding_twice_is_a_conflict_and_adds_no_goals(client: TestClient) -> None:
    client.post("/api/me/onboarding", json=_onboarding())

    response = client.post("/api/me/onboarding", json=_onboarding())

    assert response.status_code == 409
    assert len(client.get("/api/goals").json()) == 1


def test_onboarding_validation(client: TestClient) -> None:
    cases = [
        _onboarding(timezone="Mars/Olympus"),
        _onboarding(availability={"mon": 30}),  # missing days
        _onboarding(availability=dict.fromkeys(WEEK, 0)),  # no time at all
        _onboarding(availability=WEEK | {"mon": 800}),  # over 12 hours
        _onboarding(availability=WEEK | {"funday": 30}),  # not a weekday
        _onboarding(goals=[]),
        _onboarding(goals=[{"title": "x", "category": "c"}] * 4),
        _onboarding(goals=[{"title": "SQL", "category": "a"}, {"title": " sql ", "category": "b"}]),
        _onboarding(best_time_of_day="dawn"),
        _onboarding(name=""),
    ]
    for body in cases:
        response = client.post("/api/me/onboarding", json=body)
        assert response.status_code == 422, body

    assert client.get("/api/me").json()["onboarded"] is False
    assert client.get("/api/goals").json() == []


def test_update_me_changes_only_sent_fields(client: TestClient) -> None:
    client.post("/api/me/onboarding", json=_onboarding())

    response = client.patch("/api/me", json={"best_time_of_day": "morning"})

    assert response.status_code == 200
    me = response.json()
    assert me["best_time_of_day"] == "morning"
    assert me["name"] == "Sam"
    assert me["availability"] == WEEK


def test_update_me_rejects_bad_values(client: TestClient) -> None:
    for body in ({"name": None}, {"timezone": "Nowhere"}, {"availability": {"mon": 30}}):
        assert client.patch("/api/me", json=body).status_code == 422, body


def test_update_me_can_clear_best_time(client: TestClient) -> None:
    client.post("/api/me/onboarding", json=_onboarding())

    me = client.patch("/api/me", json={"best_time_of_day": None}).json()

    assert me["best_time_of_day"] is None
