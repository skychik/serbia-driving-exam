#!/usr/bin/env python3
"""Merge glossary & vocabulary for all 14 areas, compute corpus frequencies, and generate Markdown guides."""

import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")

all_q = json.load(open(os.path.join(DATA, "all_questions.json"), encoding="utf-8"))
g12 = json.load(open(os.path.join(DATA, "glossary_terms.json"), encoding="utf-8"))
g_ext = json.load(open(os.path.join(DATA, "glossary_extra_areas3_14.json"), encoding="utf-8"))
v12 = json.load(open(os.path.join(DATA, "vocabulary_words.json"), encoding="utf-8"))
v_ext = json.load(open(os.path.join(DATA, "vocabulary_extra_areas3_14.json"), encoding="utf-8"))

# Build merged glossary (dedupe by id)
seen_g = set()
merged_terms = []
for t in g12["terms"] + g_ext["terms"]:
    if t["id"] not in seen_g:
        seen_g.add(t["id"])
        merged_terms.append(t)

# Build merged vocab (dedupe by cyr)
seen_v = set()
merged_words = []
for w in v12["words"] + v_ext["words"]:
    key = w["cyr"].lower()
    if key not in seen_v:
        seen_v.add(key)
        merged_words.append(w)

# Index all 1702 questions for automatic frequency & subarea tagging
q_texts = []
for a in all_q["areas"]:
    for s in a["subcategories"]:
        for q in s["questions"]:
            txt = (q["Text"] + " " + " ".join(c["Text"] for c in q["Choices"])).lower()
            q_texts.append((a["id"], s["id"], q["qId"], txt))

def analyze_word_across_corpus(cyr_entry):
    clean = re.sub(r"\([^)]*\)", "", cyr_entry).strip().lower()
    parts = [p.strip() for p in re.split(r"[/,]", clean) if p.strip()]
    total = 0
    matched_subs = set()
    matched_areas = set()
    for p in parts:
        tok = p.split()[0]
        if len(tok) < 3:
            continue
        stem = tok[:max(3, len(tok) - 2)] if len(tok) > 5 else tok
        pat = re.compile(r"\b" + re.escape(stem))
        for aid, sid, qid, txt in q_texts:
            hits = len(pat.findall(txt))
            if hits:
                total += hits
                matched_subs.add(sid)
                matched_areas.add(aid)
    return total, sorted(matched_areas), sorted(matched_subs)

for w in merged_words:
    freq, areas_found, subs_found = analyze_word_across_corpus(w["cyr"])
    w["freq_all"] = freq
    w["areas_found"] = areas_found
    # Keep manually curated subareas + top auto-detected subareas
    merged_subs = sorted(set(w.get("sub", [])) | set(subs_found), key=lambda x: int(x))
    w["sub_all"] = merged_subs

glossary_all = {
    "meta": {
        **g12["meta"],
        "totalQuestions": sum(a["questionCount"] for a in all_q["areas"]),
        "totalAreas": len(all_q["areas"]),
        "totalTerms": len(merged_terms),
    },
    "terms": merged_terms,
}
vocab_all = {
    "categories": v12["categories"],
    "meta": {
        "totalWords": len(merged_words),
        "totalQuestions": sum(a["questionCount"] for a in all_q["areas"]),
    },
    "words": merged_words,
}

with open(os.path.join(DATA, "glossary_all.json"), "w", encoding="utf-8") as f:
    json.dump(glossary_all, f, ensure_ascii=False, indent=2)
with open(os.path.join(DATA, "vocabulary_all.json"), "w", encoding="utf-8") as f:
    json.dump(vocab_all, f, ensure_ascii=False, indent=2)

# Generate glossary_all.md
LAW_URL = g12["meta"]["source_law"]
EUPRAVA_URL = g12["meta"]["source_questions"]

lines = [
    "# Полный глоссарий терминов ПДД Сербии (все 14 областей eUprava)",
    "",
    f"> **База вопросов:** [servisi.euprava.gov.rs]({EUPRAVA_URL}) — **1 702 официальных вопроса** (828 с иллюстрациями, 0 ошибок выгрузки).",
    f"> **Закон:** [Закон о безбедности саобраћаја на путевима (ЗОБС) — Paragraf Lex]({LAW_URL})",
    "",
    "## Полная карта всех 14 областей eUprava (по порядку)",
    "",
    "| № | Область (eUprava) | Вопросов | С картинками |",
    "|---:|---|---:|---:|",
]
for a in all_q["areas"]:
    imgs = sum(1 for s in a["subcategories"] for q in s["questions"] if q.get("HasImage"))
    note = " *(лекционная)*" if a["questionCount"] == 0 else ""
    lines.append(f"| {a['order']} | **{a['name_cyr']}**{note} | {a['questionCount']} | {imgs} |")
lines.append(f"| — | **ИТОГО** | **{sum(a['questionCount'] for a in all_q['areas'])}** | **{sum(1 for a in all_q['areas'] for s in a['subcategories'] for q in s['questions'] if q.get('HasImage'))}** |")
lines.append("")

groups_order = []
grouped = {}
for t in merged_terms:
    g = t["group"]
    if g not in grouped:
        groups_order.append(g)
        grouped[g] = []
    grouped[g].append(t)

for g in groups_order:
    lines.append(f"## {g}")
    lines.append("")
    for t in grouped[g]:
        lines.append(f"### {t['cyr']} / *{t['lat']}* — {t['ru']}")
        lines.append(f"- **Смысл:** {t['meaning']}")
        lines.append(f"- **Правило:** [{t['rule']}]({LAW_URL}) | **Подобласти:** {', '.join(t['subcategories'])}")
        lines.append(f"- **Этимология:** {t['etymology']}")
        if t.get("trap"):
            lines.append(f"- ⚠️ **Ловушка:** {t['trap']}")
        for ex in t.get("examples", []):
            lines.append(f"  - *{ex}*")
        lines.append("")

with open(os.path.join(ROOT, "glossary_all.md"), "w", encoding="utf-8") as f:
    f.write("\n".join(lines))

# Generate vocabulary_all.md
vlines = [
    "# Полный словарь сербской лексики экзамена ПДД (все 14 областей · 1 702 вопроса)",
    "",
    f"> Всего отобрано **{len(merged_words)} ключевых слов и конструкций-ловушек** с подсчётом реальной частоты в 1 702 официальных вопросах eUprava.",
    "",
]
for cat in v12["categories"]:
    ws = [w for w in merged_words if w["cat"] == cat["id"]]
    ws.sort(key=lambda x: -x.get("freq_all", 0))
    vlines.append(f"## {cat['title']} ({len(ws)} слов)")
    vlines.append(f"*{cat['description']}*")
    vlines.append("")
    vlines.append("| Ћирилица | Latinica | Перевод | Встреч в 1702 вопр. | Этимология / мнемоника | Пример |")
    vlines.append("|---|---|---|---:|---|---|")
    for w in ws:
        vlines.append(f"| **{w['cyr']}** | {w['lat']} | {w['ru']} | {w.get('freq_all', 0)} | {w['etym']} | *{w['ex']}* |")
    vlines.append("")

with open(os.path.join(ROOT, "vocabulary_all.md"), "w", encoding="utf-8") as f:
    f.write("\n".join(vlines))

print(f"Done! Terms: {len(merged_terms)} | Words: {len(merged_words)} | Total Q: {glossary_all['meta']['totalQuestions']}")
