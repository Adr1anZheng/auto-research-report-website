"""Every HTTP attempt, including producer retries, must pre-reserve."""

import json
from types import SimpleNamespace

import httpx
import pytest
from research_execution.site_budget import BudgetTransport


def transport(provider, *, deny=False, progress=None):
    calls = []

    def callback(request):
        action = request.url.path.rsplit("/", 1)[1]
        calls.append((action, json.loads(request.content)))
        return httpx.Response(429 if deny and action == "reserve" else 200, json={})

    config = SimpleNamespace(
        provider="opencode-go",
        model="deepseek-v4.1-flash",
        base_url="https://opencode.ai/inference/go/openai/v1",
        proxy=None,
    )
    adapter = BudgetTransport(
        config,
        origin="http://127.0.0.1:8767",
        token="test",
        progress=progress,
        upstream=httpx.MockTransport(provider),
        callback=httpx.MockTransport(callback),
    )
    return adapter, calls


def request(adapter):
    with httpx.Client(transport=adapter) as client:
        return client.post(
            "https://opencode.ai/inference/go/openai/v1/chat/completions",
            json={
                "model": "deepseek-v4.1-flash",
                "messages": [{"role": "user", "content": "hi"}],
                "max_tokens": 100,
                "stream": False,
            },
        )


def test_definitive_usage_settled_and_unused_reservation_released():
    def provider(req):
        assert [x[0] for x in calls] == ["reserve", "sent"]
        return httpx.Response(
            200,
            json={
                "usage": {
                    "prompt_tokens": 10,
                    "completion_tokens": 20,
                    "opencode": {"billing_source": "go", "list_cost": "0.00001"},
                }
            },
        )

    adapter, calls = transport(provider)
    assert request(adapter).status_code == 200
    assert calls[-1][1] == dict(
        identity=calls[0][1]["identity"], tokens=30, cost_nusd=10000, not_sent=False
    )


def test_exhausted_never_reaches_provider():
    def provider(req):
        pytest.fail("paid request must not be sent")

    adapter, calls = transport(provider, deny=True)
    with pytest.raises(ValueError, match="site_budget_exhausted"):
        request(adapter)
    assert adapter.exhausted
    assert len(calls) == 1


@pytest.mark.parametrize("error,release", [(httpx.ConnectError, True), (httpx.ReadTimeout, False)])
def test_failure_only_refunds_when_provably_unsent(error, release):
    def provider(req):
        raise error("failure")

    adapter, calls = transport(provider)
    with pytest.raises(error):
        request(adapter)
    assert [x[0] for x in calls] == ["reserve", "sent"] + (["settle"] if release else [])


def test_missing_usage_remains_reserved():
    adapter, calls = transport(lambda req: httpx.Response(200, json={"choices": []}))
    with pytest.raises(ValueError):
        request(adapter)
    assert [x[0] for x in calls] == ["reserve", "sent"]


def test_cancel_after_reserving_refunds_without_sending():
    count = 0

    def progress(stage):
        nonlocal count
        count += 1
        if count == 2:
            raise RuntimeError("cancelled")

    adapter, calls = transport(lambda req: pytest.fail("must not send"), progress=progress)
    with pytest.raises(RuntimeError, match="cancelled"):
        request(adapter)
    assert [x[0] for x in calls] == ["reserve", "settle"]
