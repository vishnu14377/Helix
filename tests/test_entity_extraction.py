"""Entity tagging and token alignment.

Uses a hand-written WordPiece vocabulary and a tiny randomly initialised BERT,
so nothing is downloaded from the Hugging Face Hub.
"""
import pytest
import torch
from transformers import BertConfig, BertModel, BertTokenizer

import bert_processors as bp

VOCAB = [
    "[PAD]", "[UNK]", "[CLS]", "[SEP]", "[MASK]",
    "pd", "-", "l1", "status", "was", "high", "his", "##tory", "met", "ret",
    "the", "patients", "with", "and", "in", "cancer", "bladder", "pembrolizumab",
    "inter", "##pret", "##astatic", "first", "line", "maintenance", ".", ",",
]


@pytest.fixture(scope="module")
def tokenizer():
    return BertTokenizer(vocab={token: i for i, token in enumerate(VOCAB)}, do_lower_case=True)


@pytest.fixture(scope="module")
def tiny_model():
    torch.manual_seed(0)
    config = BertConfig(
        vocab_size=len(VOCAB), hidden_size=16, num_hidden_layers=1, num_attention_heads=2,
        intermediate_size=32, attn_implementation="eager",
    )
    return BertModel(config).eval()


def _terms(entities):
    return {e["text"].lower(): e for e in entities}


# ── Dictionary matching ──────────────────────────────────────────────────────

def test_short_gene_symbols_do_not_match_inside_words():
    text = "We interpret metastatic disease; treatment was retried."
    found = [term for term, _, _ in bp.find_term_occurrences(text)]
    assert "ret" not in found
    assert "met" not in found
    assert found == ["metastatic"]


def test_short_gene_symbols_match_as_whole_words():
    found = [term for term, _, _ in bp.find_term_occurrences("RET fusion and MET-amplified tumours")]
    assert found == ["ret", "met"]


def test_matching_is_case_insensitive_and_records_every_occurrence():
    text = "PD-L1 high. Later pd-l1 was low, and Pd-L1 again."
    entities = bp.extract_entities(text)
    pdl1 = _terms(entities)["pd-l1"]
    assert pdl1["text"] == "PD-L1"  # casing of the first occurrence
    assert pdl1["count"] == 3
    assert [(o["start"], o["end"]) for o in pdl1["occurrences"]] == [(0, 5), (18, 23), (37, 42)]
    assert all(text[o["start"]:o["end"]].lower() == "pd-l1" for o in pdl1["occurrences"])
    assert pdl1["position"] == 0


def test_longest_term_wins_at_a_position():
    found = [term for term, _, _ in bp.find_term_occurrences("MSI-H non-small cell lung cancer")]
    assert "msi-h" in found and "msi" not in found
    assert "non-small cell" in found and "small cell" not in found


def test_multi_word_terms_tolerate_extra_whitespace():
    found = bp.find_term_occurrences("head and\n  neck cancer")
    assert found[0] == ("head and neck", 0, 15)


@pytest.mark.parametrize(
    "text",
    [
        "Long ſclc here",  # LATIN SMALL LETTER LONG S folds to "s" under Unicode rules
        "PD-L1 in İdh1",  # LATIN CAPITAL LETTER I WITH DOT ABOVE folds to "i"
        "KRAS mutant",  # KELVIN SIGN folds to "k"
    ],
)
def test_non_ascii_case_variants_neither_crash_nor_match(text):
    entities = bp.extract_entities(text)
    found = {e["text"].lower() for e in entities}
    assert not found & {"sclc", "idh1", "kras"}
    assert all(e["text"].isascii() for e in entities)


def test_unicode_whitespace_inside_multi_word_terms_still_matches():
    assert bp.find_term_occurrences("small cell")[0] == ("small cell", 0, 10)


def test_unicode_letters_still_block_partial_word_matches():
    assert bp.find_term_occurrences("éret and reté") == []


def test_dictionary_terms_are_ascii():
    # The ASCII-only case folding in _compile_term_pattern relies on this.
    assert all(term.isascii() for term in bp._TERM_TO_TYPE)


def test_entities_without_attention_get_default_score():
    entities = bp.extract_entities("Pembrolizumab in bladder cancer")
    assert {e["type"] for e in entities} == {"drug", "disease"}
    assert all(e["attention_score"] == bp.DEFAULT_ATTENTION_SCORE for e in entities)


# ── Token alignment ──────────────────────────────────────────────────────────

def test_offsets_align_spans_to_tokens_despite_whitespace(tokenizer):
    text = "PD-L1  status\nwas high history"
    encoding = tokenizer(text, return_offsets_mapping=True)
    tokens = tokenizer.convert_ids_to_tokens(encoding["input_ids"])
    offsets = encoding["offset_mapping"]

    start = text.index("high")
    assert [tokens[i] for i in bp.token_indices_for_span(offsets, start, start + 4)] == ["high"]
    start = text.index("history")
    assert [tokens[i] for i in bp.token_indices_for_span(offsets, start, start + 7)] == ["his", "##tory"]
    assert [tokens[i] for i in bp.token_indices_for_span(offsets, 0, 5)] == ["pd", "-", "l1"]


def test_special_tokens_and_uncovered_spans_are_ignored(tokenizer):
    encoding = tokenizer("status", return_offsets_mapping=True)
    offsets = encoding["offset_mapping"]
    assert bp.token_indices_for_span(offsets, 0, 6) == [1]  # not [CLS] or [SEP]
    assert bp.token_indices_for_span(offsets, 100, 105) == []
    assert bp.span_attention([9.0, 2.0, 9.0], offsets, 100, 105) is None
    assert bp.span_attention([9.0, 2.0, 9.0], offsets, 0, 6) == 2.0


def test_entity_attention_is_mean_over_aligned_occurrences(tokenizer):
    text = "PD-L1 high, pd-l1 again"
    encoding = tokenizer(text, return_offsets_mapping=True)
    offsets = encoding["offset_mapping"]
    attention = [float(i) for i in range(len(offsets))]

    entities = bp.extract_entities(text, attention, offsets)
    pdl1 = _terms(entities)["pd-l1"]
    first = bp.span_attention(attention, offsets, 0, 5)
    second = bp.span_attention(attention, offsets, 12, 17)
    assert pdl1["attention_score"] == pytest.approx(round((first + second) / 2, 4))


def test_entity_outside_attention_window_gets_default(tokenizer):
    text = "PD-L1 high. " + "x" * 50 + " pembrolizumab"
    window = text[:11]
    encoding = tokenizer(window, return_offsets_mapping=True)
    attention = [1.0] * len(encoding["offset_mapping"])

    entities = _terms(bp.extract_entities(text, attention, encoding["offset_mapping"]))
    assert entities["pd-l1"]["attention_score"] == 1.0
    assert entities["pembrolizumab"]["attention_score"] == bp.DEFAULT_ATTENTION_SCORE


def test_attention_with_offsets_runs_on_a_tiny_model(tokenizer, tiny_model):
    attention, tokens, offsets = bp._attention_with_offsets(tokenizer, tiny_model, "PD-L1 status was high")
    assert len(attention) == len(tokens) == len(offsets)
    assert tokens[0] == "[CLS]" and offsets[0] == [0, 0]
    # Each query row sums to 1, so the per-token totals sum to the sequence length.
    assert sum(attention) == pytest.approx(len(tokens), rel=1e-4)


# ── Processors with the tiny model injected ──────────────────────────────────

def _loaded(processor, tokenizer, model):
    processor.tokenizer = tokenizer
    processor.model = model
    processor._loaded = True
    return processor


def test_process_article_reports_similarity_scores_and_entities(tokenizer, tiny_model):
    processor = _loaded(bp.PubMedBERTProcessor(), tokenizer, tiny_model)
    processor._concept_embeddings = {"biomarker_discovery": processor._get_embedding("pd - l1 status")}

    result = processor.process_article("PD-L1 status in bladder cancer", "Patients with high PD-L1 status.")

    assert -1.0 <= result["relevance_score"] <= 1.0
    assert set(result["classification_scores"]) == {"biomarker_discovery"}
    pdl1 = _terms(result["entities"])["pd-l1"]
    assert pdl1["count"] == 2
    assert result["entity_summary"]["biomarkers"] == ["PD-L1"]


def test_process_trial_embeds_only_what_it_uses(tokenizer, tiny_model, monkeypatch):
    processor = _loaded(bp.BioClinicalBERTProcessor(), tokenizer, tiny_model)
    processor._relationship_embeddings = {"companion_diagnostic": processor._get_embedding("pd - l1")}
    embedded = []
    original = processor._get_embedding
    monkeypatch.setattr(processor, "_get_embedding", lambda text: embedded.append(text) or original(text))

    trial = {
        "title": "Maintenance pembrolizumab in bladder cancer",
        "phase": "PHASE3",
        "conditions": ["Bladder Cancer"],
        "interventions": ["Pembrolizumab"],
        "eligibility_criteria": "Patients with RET fusion.",
        "indication_type": "Oncology",
    }
    result = processor.process_trial(trial)

    # One trial embedding plus one per biomarker-drug pair (RET x pembrolizumab);
    # no phase embedding is computed.
    assert len(embedded) == 2
    assert not any("clinical trial" in text for text in embedded)
    assert result["detected_line_of_therapy"] == ["Maintenance"]
    sources = {e["text"].lower(): e["source"] for e in result["entities"]}
    assert sources["pembrolizumab"] == "trial_text"
    assert sources["ret"] == "eligibility_criteria"
    flag = result["trial_classification"]["has_companion_diagnostic"]
    score = result["relationship_type_scores"]["companion_diagnostic"]
    assert flag == (score > bp.COMPANION_DIAGNOSTIC_SIMILARITY_THRESHOLD)
