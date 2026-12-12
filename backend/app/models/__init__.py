"""Package model ORM Thesora.

Impor semua model agar terdaftar pada Base.metadata.
"""

from app.models.academic_card_image import AcademicCardImage
from app.models.base import Base
from app.models.lecturer import Lecturer
from app.models.lecturer_quota import LecturerQuota
from app.models.notification import Notification
from app.models.notification_recipient import NotificationRecipient
from app.models.student import Student
from app.models.supervisor_assignment import SupervisorAssignment
from app.models.supervisor_selection_request import SupervisorSelectionRequest
from app.models.thesis_submission import ThesisSubmission
from app.models.user import User

__all__ = [
    "Base",
    "User",
    "Student",
    "Lecturer",
    "LecturerQuota",
    "ThesisSubmission",
    "SupervisorAssignment",
    "SupervisorSelectionRequest",
    "AcademicCardImage",
    "Notification",
    "NotificationRecipient",
]
