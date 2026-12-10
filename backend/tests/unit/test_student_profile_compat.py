"""Unit tests for student profile compatibility adapter (isolated, no real DB)."""

from __future__ import annotations

import pytest
from sqlalchemy import Column, Integer, MetaData, SmallInteger, String, Table, create_engine, text
from sqlalchemy.orm import sessionmaker

from app.services.student_profile_compat import (
    StudentProfileCompatibilityError,
    clear_student_profile_schema_cache,
    load_student_profile_by_user_id,
)


def _make_session():
    engine = create_engine("sqlite:///:memory:", future=True)
    SessionLocal = sessionmaker(bind=engine, future=True)
    return engine, SessionLocal


def _create_users_table(engine):
    meta = MetaData()
    Table("users", meta, Column("id", Integer, primary_key=True), Column("name", String(150)), Column("role", String(20)))
    meta.create_all(engine)


@pytest.fixture(autouse=True)
def _clear_cache():
    clear_student_profile_schema_cache()
    yield
    clear_student_profile_schema_cache()


def test_standard_schema_maps_canonical_fields():
    engine, SessionLocal = _make_session()
    _create_users_table(engine)
    meta = MetaData()
    Table(
        "students", meta,
        Column("id", Integer, primary_key=True),
        Column("user_id", Integer, nullable=False, unique=True),
        Column("student_number", String(50), nullable=False),
        Column("full_name", String(150), nullable=False),
        Column("study_program", String(150), nullable=True),
        Column("faculty", String(150), nullable=True),
        Column("cohort_year", SmallInteger, nullable=True),
        Column("profile_photo_path", String(500), nullable=True),
    )
    meta.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (id, name, role) VALUES (1, 'Nadia', 'mahasiswa')"))
        conn.execute(text("""
            INSERT INTO students (id, user_id, student_number, full_name, study_program, faculty, cohort_year, profile_photo_path)
            VALUES (10, 1, '2405637892', 'Nadia Selfi', 'Informatika', 'Fakultas Teknik', 2024, 'storage/profile_photos/3/a.jpg')
        """))
    with SessionLocal() as db:
        profile = load_student_profile_by_user_id(db, 1)
    assert profile is not None
    assert profile.full_name == "Nadia Selfi"
    assert profile.student_number == "2405637892"
    assert profile.faculty == "Fakultas Teknik"
    assert profile.study_program == "Informatika"
    assert profile.cohort_year == 2024
    assert profile.profile_photo_path == "storage/profile_photos/3/a.jpg"


def test_alias_schema_uses_explicit_fixture_mapping_only():
    # Simulates a legacy schema whose column names differ, but mapping is provided explicitly by fixture/test.
    engine, SessionLocal = _make_session()
    _create_users_table(engine)
    meta = MetaData()
    Table(
        "students", meta,
        Column("id", Integer, primary_key=True),
        Column("user_id", Integer, nullable=False, unique=True),
        Column("nim", String(50), nullable=False),
        Column("nama_lengkap", String(150), nullable=False),
        Column("program_studi", String(150), nullable=True),
        Column("fakultas", String(150), nullable=True),
        Column("tahun_masuk", SmallInteger, nullable=True),
    )
    meta.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (id, name, role) VALUES (2, 'User', 'mahasiswa')"))
        conn.execute(text("""
            INSERT INTO students (id, user_id, nim, nama_lengkap, program_studi, fakultas, tahun_masuk)
            VALUES (11, 2, '2405637892', 'Nadia Selfi', 'Informatika', 'Fakultas Teknik', 2024)
        """))
    explicit_mapping = {
        "full_name": ("nama_lengkap",),
        "student_number": ("nim",),
        "faculty": ("fakultas",),
        "study_program": ("program_studi",),
        "cohort_year": ("tahun_masuk",),
    }
    allowed_columns = {"id", "user_id", "nim", "nama_lengkap", "program_studi", "fakultas", "tahun_masuk"}
    with SessionLocal() as db:
        profile = load_student_profile_by_user_id(db, 2, field_sources=explicit_mapping, allowed_columns=allowed_columns)
    assert profile is not None
    assert profile.full_name == "Nadia Selfi"
    assert profile.student_number == "2405637892"
    assert profile.faculty == "Fakultas Teknik"
    assert profile.study_program == "Informatika"
    assert profile.cohort_year == 2024
    assert profile.profile_photo_path is None


def test_missing_faculty_returns_none_without_fabrication():
    engine, SessionLocal = _make_session()
    _create_users_table(engine)
    meta = MetaData()
    Table("students", meta, Column("id", Integer, primary_key=True), Column("user_id", Integer, nullable=False),
          Column("student_number", String(50), nullable=False), Column("full_name", String(150), nullable=False),
          Column("study_program", String(150), nullable=True), Column("cohort_year", SmallInteger, nullable=True))
    meta.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (id, name, role) VALUES (1, 'Nadia', 'mahasiswa')"))
        conn.execute(text("INSERT INTO students (id,user_id,student_number,full_name,study_program,cohort_year) VALUES (1,1,'2405637892','Nadia Selfi','Informatika',2024)"))
    with SessionLocal() as db:
        profile = load_student_profile_by_user_id(db, 1)
    assert profile is not None
    assert profile.faculty is None
    assert profile.cohort_year == 2024


def test_missing_cohort_year_returns_none():
    engine, SessionLocal = _make_session()
    _create_users_table(engine)
    meta = MetaData()
    Table("students", meta, Column("id", Integer, primary_key=True), Column("user_id", Integer, nullable=False),
          Column("student_number", String(50), nullable=False), Column("full_name", String(150), nullable=False),
          Column("study_program", String(150), nullable=True), Column("faculty", String(150), nullable=True))
    meta.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (id, name, role) VALUES (1, 'Nadia', 'mahasiswa')"))
        conn.execute(text("INSERT INTO students (id,user_id,student_number,full_name,study_program,faculty) VALUES (1,1,'2405637892','Nadia Selfi','Informatika','Fakultas Teknik')"))
    with SessionLocal() as db:
        profile = load_student_profile_by_user_id(db, 1)
    assert profile is not None
    assert profile.cohort_year is None
    assert profile.faculty == "Fakultas Teknik"


def test_missing_both_optional_fields_returns_none():
    engine, SessionLocal = _make_session()
    _create_users_table(engine)
    meta = MetaData()
    Table("students", meta, Column("id", Integer, primary_key=True), Column("user_id", Integer, nullable=False),
          Column("student_number", String(50), nullable=False), Column("full_name", String(150), nullable=False),
          Column("study_program", String(150), nullable=True))
    meta.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (id, name, role) VALUES (1, 'Nadia', 'mahasiswa')"))
        conn.execute(text("INSERT INTO students (id,user_id,student_number,full_name,study_program) VALUES (1,1,'2405637892','Nadia Selfi','Informatika')"))
    with SessionLocal() as db:
        profile = load_student_profile_by_user_id(db, 1)
    assert profile is not None
    assert profile.faculty is None
    assert profile.cohort_year is None
    assert profile.full_name == "Nadia Selfi"


def test_missing_relation_row_returns_none():
    engine, SessionLocal = _make_session()
    _create_users_table(engine)
    meta = MetaData()
    Table("students", meta, Column("id", Integer, primary_key=True), Column("user_id", Integer, nullable=False),
          Column("student_number", String(50), nullable=False), Column("full_name", String(150), nullable=False))
    meta.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (id, name, role) VALUES (99, 'NoStudent', 'mahasiswa')"))
    with SessionLocal() as db:
        profile = load_student_profile_by_user_id(db, 99)
    assert profile is None


def test_missing_required_column_raises_clear_error():
    engine, SessionLocal = _make_session()
    _create_users_table(engine)
    meta = MetaData()
    # missing full_name (required)
    Table("students", meta, Column("id", Integer, primary_key=True), Column("user_id", Integer, nullable=False),
          Column("student_number", String(50), nullable=False))
    meta.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (id, name, role) VALUES (1, 'Nadia', 'mahasiswa')"))
        conn.execute(text("INSERT INTO students (id,user_id,student_number) VALUES (1,1,'2405637892')"))
    with SessionLocal() as db:
        with pytest.raises(StudentProfileCompatibilityError):
            load_student_profile_by_user_id(db, 1)


def test_null_or_empty_values_normalized_to_none():
    engine, SessionLocal = _make_session()
    _create_users_table(engine)
    meta = MetaData()
    Table("students", meta, Column("id", Integer, primary_key=True), Column("user_id", Integer, nullable=False),
          Column("student_number", String(50), nullable=False), Column("full_name", String(150), nullable=False),
          Column("study_program", String(150), nullable=True), Column("faculty", String(150), nullable=True),
          Column("cohort_year", String(20), nullable=True), Column("profile_photo_path", String(500), nullable=True))
    meta.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (id, name, role) VALUES (1, 'Nadia', 'mahasiswa')"))
        conn.execute(text("""
            INSERT INTO students (id,user_id,student_number,full_name,study_program,faculty,cohort_year,profile_photo_path)
            VALUES (1,1,'2405637892','  Nadia Selfi  ','  ','', '  ', '')
        """))
    with SessionLocal() as db:
        profile = load_student_profile_by_user_id(db, 1)
    assert profile is not None
    assert profile.full_name == "Nadia Selfi"
    assert profile.study_program is None
    assert profile.faculty is None
    assert profile.cohort_year is None
    assert profile.profile_photo_path is None
