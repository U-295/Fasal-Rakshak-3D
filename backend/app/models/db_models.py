from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    full_name = Column(String(255), nullable=False)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    scans = relationship(
        "ScanRecord",
        back_populates="owner",
        cascade="all, delete-orphan",
    )


class ScanRecord(Base):
    __tablename__ = "scan_records"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    crop_name = Column(String(255), nullable=False)
    scientific_name = Column(String(255), nullable=False)
    overall_diagnosis = Column(String(512), nullable=False)
    confidence = Column(Float, nullable=False)
    health_score = Column(Integer, nullable=False)
    language = Column(String(16), default="en", nullable=False)
    albedo_path = Column(String(512), nullable=False)
    depth_path = Column(String(512), nullable=False)
    normal_path = Column(String(512), nullable=False)
    vein_path = Column(String(512), nullable=False)
    diagnostic_json = Column(Text, nullable=False)

    owner = relationship("User", back_populates="scans")
