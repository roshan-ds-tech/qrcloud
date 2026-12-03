"""Application error types that map cleanly onto HTTP error responses.

Handlers raise these; the ``api_handler`` wrapper in ``http.py`` turns them into
the standard ``{"error": {"code", "message", "details"}}`` response.
"""

from typing import Any


class AppError(Exception):
    """Base error carrying an HTTP status, a machine-readable code and details."""

    status = 500
    code = "INTERNAL_ERROR"

    def __init__(self, message: str, details: list[dict[str, Any]] | None = None):
        super().__init__(message)
        self.message = message
        self.details = details or []


class ValidationError(AppError):
    status = 400
    code = "VALIDATION_ERROR"


class UnauthorizedError(AppError):
    status = 401
    code = "UNAUTHORIZED"


class NotFoundError(AppError):
    status = 404
    code = "NOT_FOUND"


class PayloadTooLargeError(AppError):
    status = 413
    code = "PAYLOAD_TOO_LARGE"


class QuotaExceededError(AppError):
    status = 429
    code = "QUOTA_EXCEEDED"


class ForbiddenError(AppError):
    status = 403
    code = "FORBIDDEN"
