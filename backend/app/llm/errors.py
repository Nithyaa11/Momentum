class LLMError(Exception):
    """Something went wrong talking to the LLM."""

    retryable = False


class LLMUnavailable(LLMError):
    """The LLM can't be used right now (no key, network, quota, outage).
    Callers should fall back to a non-AI path instead of failing the request."""


class LLMRateLimited(LLMUnavailable):
    retryable = True


class LLMServerError(LLMUnavailable):
    retryable = True


class LLMBadResponse(LLMError):
    """The provider answered, but not with something we can use (blocked, empty, malformed)."""
