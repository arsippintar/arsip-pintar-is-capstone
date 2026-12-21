"""Test engine klasifikasi berbasis keyword (persentase keyword OCR)."""

from __future__ import annotations

from app.core.keyword_classifier import (
    SYSTEM_CATEGORY_KEYWORDS,
    CustomCategorySpec,
    build_keyword_index,
    classify_by_keywords,
    normalize_keyword,
    normalize_text,
    score_categories,
)


class TestNormalize:
    def test_lowercase_and_trim(self):
        assert normalize_text("  KARTU  RENCANA STUDI ") == "kartu rencana studi"

    def test_punctuation_becomes_space(self):
        assert normalize_text("Transkrip Nilai (Akademik)") == "transkrip nilai akademik"

    def test_repeated_space_collapsed(self):
        assert normalize_text("khs   ips   ipk") == "khs ips ipk"

    def test_normalize_keyword_matches_text_form(self):
        assert normalize_keyword("Kartu Rencana Studi") == "kartu rencana studi"

    def test_empty_input(self):
        assert normalize_text("") == ""
        assert normalize_text(None) == ""


class TestBuildIndex:
    def test_system_categories_present_by_default(self):
        index = build_keyword_index()
        assert set(index.keys()) == set(SYSTEM_CATEGORY_KEYWORDS.keys())

    def test_custom_category_added(self):
        index = build_keyword_index(
            [CustomCategorySpec(nama="Kartu Keluarga", keywords=["kartu keluarga"])]
        )
        assert "Kartu Keluarga" in index

    def test_custom_category_overrides_system_keyword(self):
        """Kategori dengan nama sama persis replaces keyword sistem."""
        index = build_keyword_index(
            [CustomCategorySpec(nama="KRS", keywords=["kartu studi saja"])]
        )
        assert index["KRS"] == ["kartu studi saja"]

    def test_case_insensitive_override_keeps_canonical_name(self):
        index = build_keyword_index(
            [CustomCategorySpec(nama="krs", keywords=["kartu studi saja"])]
        )
        assert index["KRS"] == ["kartu studi saja"]
        assert "krs" not in index

    def test_inactive_category_ignored(self):
        index = build_keyword_index(
            [
                CustomCategorySpec(
                    nama="Nonaktif", keywords=["abc"], is_active=False
                )
            ]
        )
        assert "Nonaktif" not in index

    def test_empty_keyword_list_kept_as_empty(self):
        """Kategori custom tanpa keyword tetap ada tapi tidak dinilai."""
        index = build_keyword_index(
            [CustomCategorySpec(nama="Kosong", keywords=[])]
        )
        assert index["Kosong"] == []


class TestScoreCategories:
    def test_percentage_is_matched_over_total(self):
        index = {"Uji": ["alpha", "beta", "gamma", "delta"]}
        scores = score_categories("alpha beta gamma", index)
        assert scores[0].nama == "Uji"
        assert scores[0].persen == 75.0
        assert scores[0].jumlah_kocok == 3

    def test_empty_category_not_scored(self):
        scores = score_categories("apa saja", {"Kosong": []})
        assert scores == []

    def test_sorted_by_percentage_then_keyword_count(self):
        """Persentase seri dipecah dengan jumlah keyword cocok lebih banyak."""
        index = {
            "A": ["satu", "dua"],
            "B": ["satu", "dua", "tiga"],
        }
        scores = score_categories("satu dua tiga", index)
        assert scores[0].nama == "B"
        assert scores[0].persen == scores[1].persen == 100.0
        assert scores[0].jumlah_kocok > scores[1].jumlah_kocok

    def test_no_match_gives_zero_percent(self):
        scores = score_categories("tidak ada kaitannya", {"A": ["xyz"]})
        assert scores[0].persen == 0.0
        assert scores[0].keyword_cocok == []


class TestClassifyByKeywords:
    def test_system_category_detected(self):
        res = classify_by_keywords(
            "KARTU RENCANA STUDI. SKS yang diambil 24. Mata kuliah yang ditempuh.",
            min_percent=40.0,
        )
        assert res.label == "KRS"
        assert res.is_valid is True
        assert res.confidence > 0.4

    def test_below_threshold_is_invalid(self):
        res = classify_by_keywords(
            "dokumen acak tanpa kata kunci sama sekali",
            min_percent=40.0,
        )
        assert res.is_valid is False
        assert res.confidence == 0.0
        assert res.keyword_cocok == []

    def test_custom_category_wins(self):
        specs = [
            CustomCategorySpec(
                nama="Kartu Keluarga",
                keywords=["kartu keluarga", "ayah", "ibu", "anak"],
            )
        ]
        res = classify_by_keywords(
            "KARTU KELUARGA. Nama ayah: Budi. Nama ibu: Sari. Nama anak: Dimas.",
            custom_categories=specs,
            min_percent=40.0,
        )
        assert res.label == "Kartu Keluarga"
        assert res.is_valid is True
        assert res.skor_per_kategori[0].keyword_cocok

    def test_custom_override_of_system_category(self):
        """Keyword custom menggantikan keyword sistem untuk nama yang sama."""
        specs = [
            CustomCategorySpec(
                nama="KRS",
                keywords=["formulir pendaftaran", "kode mhs"],
            )
        ]
        res = classify_by_keywords(
            "FORMULIR PENDAFTARAN / KODE MHS", custom_categories=specs, min_percent=50.0
        )
        assert res.label == "KRS"
        assert res.is_valid is True

    def test_confidence_equals_percentage_ratio(self):
        specs = [
            CustomCategorySpec(nama="Uji", keywords=["a", "b", "c", "d"])
        ]
        res = classify_by_keywords(
            "a b", custom_categories=specs, min_percent=10.0
        )
        assert res.confidence == 0.5

    def test_alasan_mentions_percentage(self):
        res = classify_by_keywords(
            "kartu hasil studi khs ips", min_percent=40.0
        )
        assert "%" in res.alasan

    def test_rincian_dict_serializable(self):
        res = classify_by_keywords("kartu hasil studi khs", min_percent=40.0)
        rincian = res.rincian_dict()
        assert isinstance(rincian, list)
        assert rincian[0]["nama"] in ("KHS", "KRS", "Transkrip", "Sertifikat")
        assert "persen" in rincian[0]

    def test_category_without_keyword_is_not_scored(self):
        """Kategori tanpa keyword tidak ikut dinilai sama sekali."""
        specs = [CustomCategorySpec(nama="Kosong", keywords=[])]
        res = classify_by_keywords("apa saja", custom_categories=specs)
        # Kategori sistem tetap ada, tapi "Kosong" tidak muncul di skor.
        assert res.is_valid is False
        assert "Kosong" not in [s.nama for s in res.skor_per_kategori]

    def test_no_keyword_match_anywhere_is_invalid(self):
        res = classify_by_keywords(
            "dokumen acak yang tidak punya kaitan sama sekali",
            min_percent=40.0,
        )
        assert res.is_valid is False
        assert res.confidence == 0.0
        assert res.keyword_cocok == []
        assert res.label is not None  # kategori teratas tetap diisi buat koreksi manual
