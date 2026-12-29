#!/usr/bin/env python3
"""Recompute accurate token-sequence vocabulary frequencies & area mappings, fix glossary exam rules, and regenerate Markdown guides from tracked files."""

import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")

all_q = json.load(open(os.path.join(DATA, "all_questions.json"), encoding="utf-8"))
g = json.load(open(os.path.join(DATA, "glossary_all.json"), encoding="utf-8"))
v = json.load(open(os.path.join(DATA, "vocabulary_all.json"), encoding="utf-8"))

# 1. Apply M8 & Nit #1 corrections to glossary_all.json
for t in g["terms"]:
    if t["id"] == "vucenje_vozila":
        t["meaning"] = (
            "• На гибком тросе (уже): расстояние 3–5 м (середина обозначена красной тканью), тормоза и руль у буксируемого ДОЛЖНЫ работать! "
            "• На жёсткой сцепке (крута веза — полуга): расстояние может быть и меньше 3 м, но НЕ БОЛЕЕ 5 м (≤ 5 м, qId 10202, 10203); "
            "если не работает рабочая тормозная система (радна кочница), буксировка на жёсткой сцепке ЗАПРЕЩЕНА, если фактическая (укупна) масса буксируемого больше фактической (укупне) массы тягача (qId 10533), а рулевое управление должно быть исправно! "
            "• Если не работает руль — ТОЛЬКО погрузкой (ослањањем или вешањем). "
            "• Макс. скорость буксировки в Сербии: 40 km/h. Ночью и при плохой видимости буксировка запрещена, если не горят габариты/аварийка (кроме жёлтого маячка). На автобане — только до первого съезда."
        )
        t["examples"] = [
            "Одстојање код круте везе може да износи и мање од 3 m, али не више од 5 m. (qId 10202, 10203)",
            "Крутом везом није дозвољено вући возило чија је укупна маса већа од укупне масе вучног возила и коме је неисправна радна кочница. (qId 10533)",
        ]
    elif t["id"] == "vozila_pod_pratnjom_prvenstvo":
        t["meaning"] = (
            "• Возила под пратњом (эскорт полиции/армии): мигают КРАСНЫЙ + СИНИЙ (црвено и плаво светло) и подают звуковой сигнал. "
            "Имеют приоритет над другими ТС на перекрёстках, регулируемых правилами движения и дорожными знаками/разметкой (но НЕ поверх регулировщика и светофора — qId 10573!). "
            "Водитель, встретивший их, обязан выполнять команды сопровождения и ПО НЕОБХОДИМОСТИ (по потреби) съехать с проезжей части или остановиться (qId 10580). Колонну под сопровождением обгонять нельзя (qId 9794). "
            "• Возила са правом првенства пролаза (полиция, скорая, пожарные): мигают СИНИМ + сирена; могут подавать ТОЛЬКО световые сигналы без сирены, если одновременно обеспечена видимость/безопасность, скорость в пределах разрешённой и это нужно для служебного задания (qId 10584, 10585)."
        )
        t["trap"] = (
            "Не пишите «обавезно зауставити» для возила под пратњом — правильный ответ в qId 10580: «по потреби померити / зауставити»! "
            "И приоритет у них — поверх правил и знаков, но НЕ поверх регулировщика и светофора (qId 10573). Жёлтый маячок преимущества не даёт."
        )
        t["examples"] = [
            "Возила под пратњом имају првенство на раскрсницама регулисаним правилима и саобраћајним знаковима (qId 10573); дужни сте по потреби зауставити возило (qId 10580).",
            "Возило са првенством пролаза може давати само светлосне знаке без сирене уз испуњење 3 услова (qId 10584, 10585).",
        ]
    elif t["id"] == "prevoz_tereta_i_lica":
        t["meaning"] = (
            "• Груз (терет) не должен превышать НДМ, закрывать обзор/свет/номера, шуметь, пылить, падать или портить дорогу. "
            "• Выступ груза спереди: не более 1 м (qId 8634); сзади: не более 1/6 ДЛИНЫ САМОГО ГРУЗА (1/6 своје дужине), максимум 1,5 м, причём остальная часть груза должна опираться на грузовую платформу (qId 8635). "
            "• Маркировка сзади: на грузовом ТС и прицепе (теретно и прикључно возило) груз, выступающий за заднюю точку, обязан быть обозначен специальной полосатой табличкой (прописана табла — qId 8637, 8638), а НЕ красной тканью! "
            "• Дети ростом до 135 см обязаны ехать в детском автокресле (безбедносно седиште), ребёнок до 12 лет не может сидеть спереди (кроме люльки до 3 лет против хода с отключённой подушкой)."
        )
        t["examples"] = [
            "Терет сзади не сме да пређе за више од 1/6 своје дужине, а највише за 1,5 m (qId 8635); спереди највише до 1 m (qId 8634).",
            "На теретном или прикључном возилу истурени терет позади означава се прописаном таблом (qId 8637, 8638).",
        ]
    elif t["id"] == "psihofizicki_uslovi_teorija":
        t["cyr"] = "Психички процеси, време реакције, пажња и умор"
        t["lat"] = "Psihički procesi, vreme reakcije, pažnja i umor"
        t["cyr_stressed"] = "Пси́хички про́цеси, вре́ме реа́кције, па́жња и у́мор"
        t["lat_stressed"] = "Psíhički prócesi, vréme reákcije, pážnja i úmor"
    elif t["id"] == "zdravstveni_pregled_redovni":
        t["cyr"] = "Здравствени преглед (редовни)"
        t["lat"] = "Zdravstveni pregled (redovni)"
        t["cyr_stressed"] = "Здра́вствени пре́глед (ре́довни)"
        t["lat_stressed"] = "Zdrávstveni prégled (rédovni)"

with open(os.path.join(DATA, "glossary_all.json"), "w", encoding="utf-8") as f:
    json.dump(g, f, ensure_ascii=False, indent=2)

# 2. Count curated forms exactly. Use stem matching for older entries without a form list.
WORD_RE = re.compile(r"[а-яђјљњћџ]+")

q_docs = []
for a in all_q["areas"]:
    for s in a["subcategories"]:
        for q in s["questions"]:
            raw = (q["Text"] + " " + " ".join(c["Text"] for c in q["Choices"])).lower()
            tokens = WORD_RE.findall(raw)
            q_docs.append((a["id"], s["id"], q["qId"], tokens, " " + " ".join(tokens) + " "))

# Serbian inflected stem matcher per token:
# - Short tokens (<= 3 chars, prepositions/particles like "с", "у", "не", "при", "док", "јер", "ван", "врх", "крв", "трг", "рок"): exact token match!
# - Multi-word phrases: match ALL tokens in exact sequence (each token either exact if short, or stem-prefix on same word boundary if inflectable).
def compile_phrase_pattern(phrase):
    toks = WORD_RE.findall(phrase.lower())
    if not toks:
        return None
    parts = []
    for tok in toks:
        if len(tok) <= 3 or tok in ("само", "иако", "осим", "када", "испод", "испред", "преко", "поред", "након", "услед", "ради", "чему", "међу", "увек", "одмах", "током", "току", "мери", "право", "улево", "удесно", "уназад", "наиме", "помоћу", "уколико", "истовремено", "односно", "најмање", "највише"):
            parts.append(re.escape(tok))
        elif tok.endswith(("ти", "ћи")) and len(tok) >= 5:
            # Verb infinitive: match infinitive stem (drop -ти/-ати/-ити/-ети carefully)
            stem = tok[:-2] if len(tok) <= 6 else tok[:-3]
            parts.append(re.escape(stem) + r"[а-яђјљњћџ]*")
        elif len(tok) >= 6:
            parts.append(re.escape(tok[:-2]) + r"[а-яђјљњћџ]*")
        else:
            # 4-5 char noun/adj (e.g., "лице", "смер", "боја", "пуна", "већи")
            stem = tok[:-1] if tok[-1] in "аеиоу" and len(tok) >= 4 else tok
            parts.append(re.escape(stem) + r"[а-яђјљњћџ]{0,4}")
    return re.compile(r"(?<= )" + r" ".join(parts) + r"(?= )")

def extract_variants(cyr_entry):
    # Strip parenthetical Russian glosses like (+ тв. п.) or (мн. точкови), keep Serbian parentheticals only as optional
    # First split by "/" outside parentheses
    cleaned = re.sub(r"\(\+[^)]*\)", "", cyr_entry)
    cleaned = re.sub(r"\(мн\.[^)]*\)", "", cleaned)
    # Remove remaining parenthetical hints for base matching, unless the base is a single word with a Serbian collocation
    base = re.sub(r"\([^)]*\)", "", cleaned).strip()
    variants = [p.strip() for p in re.split(r"[/,]", base) if p.strip()]
    # Special handling: if entry has "(се)" etc., already stripped cleanly
    return [p for p in variants if WORD_RE.findall(p.lower())]

v["meta"]["totalWords"] = len(v["words"])
for w in v["words"]:
    forms = set(w.get("forms", []))
    variants = extract_variants(w["cyr"])
    pats = [compile_phrase_pattern(p) for p in variants]
    pats = [p for p in pats if p is not None]
    total = 0
    areas_found = set()
    subs_found = set()
    for aid, sid, qid, tokens, joined in q_docs:
        hits = sum(tok in forms for tok in tokens) if forms else sum(len(pat.findall(joined)) for pat in pats)
        if hits:
            total += hits
            areas_found.add(aid)
            subs_found.add(sid)
    w["freq_all"] = total
    w["areas_found"] = sorted(areas_found, key=lambda x: int(x))
    # Preserve curated subareas for lecture-only topics, plus accurate matched subareas
    curated = set(w.get("sub", []))
    w["sub_all"] = sorted(curated | subs_found, key=lambda x: int(x))

with open(os.path.join(DATA, "vocabulary_all.json"), "w", encoding="utf-8") as f:
    json.dump(v, f, ensure_ascii=False, indent=2)

# Verify the three specific phrases flagged in M9!
for check in ("при чему", "с обзиром на", "у толикој мери", "дозвољено / забрањено", "односно"):
    row = next((w for w in v["words"] if w["cyr"] == check), None)
    if row:
        print(f"  FREQ CHECK '{check}': {row['freq_all']} (areas={len(row['areas_found'])}, subs={len(row['sub_all'])})")

# 3. Regenerate glossary_all.md & vocabulary_all.md cleanly from tracked files
LAW_URL = g["meta"]["source_law"]
lines = [
    "# Полный глоссарий терминов ПДД Сербии (все 14 областей eUprava, с ударениями)",
    "",
    "> **База вопросов:** официальный портал eUprava / МУП Сербии (`servisi.euprava.gov.rs`) — **1 702 вопроса** (828 с иллюстрациями).",
    f"> **Закон:** [Закон о безбедности саобраћаја на путевима (ЗОБС) — Paragraf Lex]({LAW_URL})",
    "",
]
groups_order, grouped = [], {}
for t in g["terms"]:
    grp = t["group"]
    if grp not in grouped:
        groups_order.append(grp)
        grouped[grp] = []
    grouped[grp].append(t)

for grp in groups_order:
    lines.append(f"## {grp}")
    lines.append("")
    for t in grouped[grp]:
        cs = t.get("cyr_stressed", t["cyr"])
        ls = t.get("lat_stressed", t["lat"])
        tip = f" *(произношение: {t['pron_tip']})*" if t.get("pron_tip") else ""
        lines.append(f"### {cs} / *{ls}* — {t['ru']}{tip}")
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

vlines = [
    "# Полный словарь сербской лексики экзамена ПДД (все 14 областей, с ударениями)",
    "",
    f"> Всего **{len(v['words'])}**. Частота учитывает формы слов в вопросах и вариантах ответов по всем 1 702 билетам.",
    "",
]
for cat in v["categories"]:
    ws = [w for w in v["words"] if w["cat"] == cat["id"]]
    ws.sort(key=lambda x: -x.get("freq_all", 0))
    vlines.append(f"## {cat['title']} ({len(ws)} слов)")
    vlines.append(f"*{cat['description']}*")
    vlines.append("")
    vlines.append("| Ћирилица (с ударением) | Latinica | Перевод | Частота | Этимология / произношение | Пример |")
    vlines.append("|---|---|---|---:|---|---|")
    for w in ws:
        tip = f" 🔊 *{w['pron_tip']}*" if w.get("pron_tip") else ""
        vlines.append(f"| **{w.get('cyr_stressed', w['cyr'])}** | {w.get('lat_stressed', w['lat'])} | {w['ru']} | {w.get('freq_all', 0)} | {w['etym']}{tip} | *{w['ex']}* |")
    vlines.append("")

with open(os.path.join(ROOT, "vocabulary_all.md"), "w", encoding="utf-8") as f:
    f.write("\n".join(vlines))

print("Updated glossary_all.json, vocabulary_all.json, glossary_all.md, vocabulary_all.md.")
