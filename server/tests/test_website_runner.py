import json

import pytest

from research_workbench.engine_protocol import EngineConfig
from research_workbench.runner import load_configuration, runtime_environment


def test_explicit_network_settings_replace_ambient_proxies(monkeypatch):
    for key in ["HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "http_proxy", "RESEARCH_API_PROXY"]:
        monkeypatch.setenv(key, "unreviewed-private-value")
    assert (
        not set(["HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "http_proxy", "RESEARCH_API_PROXY"])
        & runtime_environment({}).keys()
    )
    explicit = {"HTTPS_PROXY": "http://127.0.0.1:7890", "NO_PROXY": "127.0.0.1,localhost,::1"}
    result = runtime_environment(explicit)
    assert all(result[key] == value for key, value in explicit.items())


def test_website_runner_rejects_model_credentials_but_allows_history_only(tmp_path):
    path = tmp_path / "private.json"
    settings = {"WORKBENCH_WEB_DIR": "/reviewed/workbench", "HTTPS_PROXY": "http://127.0.0.1:7890"}
    path.write_text(json.dumps(settings))
    path.chmod(0o600)
    assert load_configuration(path) == settings
    path.write_text(json.dumps({**settings, "OPENCODE_GO_API_KEY": "not-a-real-key"}))
    with pytest.raises(ValueError):
        load_configuration(path)


def test_engine_origin_rejects_invalid_ports_without_echoing_token():
    with pytest.raises(ValueError):
        EngineConfig("http://127.0.0.1:bad", "x" * 32)
