"""Command-line interviewer: ask questions from questions.json, score typed answers with Gemini.

Run: python interview.py          (python interview.py --selftest needs no key)
"""
import json
import os
import random
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

from pydantic import BaseModel

HERE = Path(__file__).parent
MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
API = "https://generativelanguage.googleapis.com/v1beta/models/"
SCHEMA = {
    "type": "object",
    "properties": {
        "score": {"type": "integer"},
        "covered": {"type": "array", "items": {"type": "string"}},
        "missed": {"type": "array", "items": {"type": "string"}},
        "feedback": {"type": "string"},
        "follow_up": {"type": "string"},
    },
    "required": ["score", "covered", "missed", "feedback", "follow_up"],
}
HOW_MANY = 5


class Grade(BaseModel):
    score: int
    covered: list[str]
    missed: list[str]
    feedback: str
    follow_up: str = ""


# used when a question has no rubric of its own
GENERIC = {
    "coding": ["a correct approach to the problem", "states time and space complexity", "handles edge cases", "explains the reasoning clearly"],
    "system_design": ["clarifies requirements and scale", "names the main components and how data flows", "describes the data model or storage choice", "discusses bottlenecks and trade-offs"],
    "behavioral": ["a specific real situation", "what the candidate personally did", "the result", "what they learned"],
}


def key_points(question):
    return question.get("rubric", {}).get("key_points") or GENERIC[question["category"]]


class ModelError(Exception):
    """Gemini could not be reached or refused. The message is safe to show."""


def saved_key(path=HERE / ".env"):
    """The key from a GEMINI_API_KEY=... line in .env, else the environment variable, else None."""
    if path.exists():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            name, _, value = line.partition("=")
            value = value.strip().strip("\"'")
            if name.strip() == "GEMINI_API_KEY" and value:
                return value
    return os.environ.get("GEMINI_API_KEY") or None


def http(url, key, body=None):
    """One request to Gemini. The key goes in a header, never in the address."""
    request = urllib.request.Request(url, json.dumps(body).encode() if body else None,
                                     {"x-goog-api-key": key, "Content-Type": "application/json"})
    for wait in (2, 6, None):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code in (500, 503) and wait:  # Gemini is briefly overloaded
                time.sleep(wait)
                continue
            reasons = {429: "The free limit is used up for now", 400: "Gemini rejected the request or the key",
                       403: "The API key was rejected", 404: f"The model {MODEL} is not available to this key",
                       503: "Gemini is overloaded, try again in a minute"}
            raise ModelError(reasons.get(error.code, f"Gemini returned error {error.code}")) from None
        except (OSError, ValueError):
            raise ModelError("Could not reach Gemini") from None


def generate(key, prompt, system=None, schema=None):
    """Gemini's text answer, or "" if it stopped early or was blocked."""
    body = {"contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"thinkingConfig": {"thinkingLevel": "low"}}}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    if schema:
        body["generationConfig"].update(responseMimeType="application/json", responseJsonSchema=schema)
    candidates = http(f"{API}{MODEL}:generateContent", key, body).get("candidates") or [{}]
    if candidates[0].get("finishReason") != "STOP":
        return ""
    parts = candidates[0].get("content", {}).get("parts", [])
    return "".join(p.get("text", "") for p in parts if not p.get("thought"))


def load_questions(company):
    """HR and technical questions only: the others have no rubric yet."""
    bank = json.loads((HERE / "questions.json").read_text(encoding="utf-8"))
    return [q for q in bank if q["company"] == company and "rubric" in q]


def pick(questions, n=HOW_MANY, seen=()):
    """Random questions, always opening with 'Tell me about yourself' when the company has it."""
    opener = [q for q in questions if q["question"] == "Tell me about yourself."]
    rest = [q for q in questions if q not in opener]
    age = {i: order for order, i in enumerate(seen)}  # seen is oldest first
    rest = sorted(random.sample(rest, len(rest)), key=lambda q: age.get(q.get("id"), -1))
    return (opener + rest)[:n]


def grade(client, question, answer, follow_up=None):
    """Return a Grade, or None when there is no usable score."""
    rules = (HERE / "scoring.md").read_text(encoding="utf-8")
    request = {
        "question": question["question"],
        "key_points": key_points(question),
        "candidate_answer": answer,
    }
    if follow_up:
        request["follow_up_question"], request["follow_up_answer"] = follow_up
    text = generate(client, json.dumps(request),
                    "You grade one job interview answer using these rules.\n\n" + rules, SCHEMA)
    try:
        result = Grade.model_validate_json(text)
    except ValueError:
        return None
    return result if 0 <= result.score <= 4 else None


def run(client, questions, ask=input):
    """Ask each question. Returns one record per answered question."""
    records = []
    for number, question in enumerate(questions, 1):
        print(f"\nQ{number}. {question['question']}")
        answer = ask("> ").strip()
        record = {"question": question["question"], "answer": answer, "grade": None}
        records.append(record)
        if not question["rubric"]["scored"]:
            continue
        if not answer:
            record["grade"] = {"score": 0, "covered": [], "missed": question["rubric"]["key_points"],
                               "feedback": "No answer."}
            continue
        try:
            result = grade(client, question, answer)
        except ModelError as error:
            print(f"(Could not score this answer: {error}. It is saved unscored.)")
            continue
        if result:
            record["grade"] = result.model_dump()
    return records


def report(records):
    scored = [r for r in records if r["grade"]]
    for r in scored:
        print(f"\n{r['question']}\n  {r['grade']['score']}/4  {r['grade']['feedback']}")
    if scored:
        total = sum(r["grade"]["score"] for r in scored)
        print(f"\nTotal: {total}/{4 * len(scored)}. Advice only; a person decides.")
    else:
        print("\nNothing was scored.")


def main():
    client = saved_key()
    if not client:
        sys.exit("No key. Put GEMINI_API_KEY=... in the .env file first.")
    try:
        http(API + MODEL, client)  # fail before the interview, not after the first answer
    except ModelError as error:
        sys.exit(f"Cannot use Gemini: {error}.")

    bank = json.loads((HERE / "questions.json").read_text(encoding="utf-8"))
    companies = sorted({q["company"] for q in bank if "rubric" in q})
    print("Companies: " + ", ".join(companies))
    typed = input("Which company? ").strip().lower()
    company = next((c for c in companies if c.lower() == typed), None)
    if not company:
        sys.exit("Unknown company.")

    print("Your answers are sent to Google for scoring and saved on this computer.")
    records = run(client, pick(load_questions(company)))
    out = HERE / f"result-{datetime.now():%Y%m%d-%H%M%S}.json"
    out.write_text(json.dumps({"company": company, "answers": records}, indent=1), encoding="utf-8")
    report(records)
    print(f"Saved to {out.name}")


def selftest():
    """Runs the real request code against a fake Gemini reply."""
    global http

    def fake(url, key, body=None):
        assert url.endswith(f"{MODEL}:generateContent") and key == "test"
        assert body["generationConfig"]["responseJsonSchema"] == SCHEMA and body["systemInstruction"]
        text = json.dumps({"score": 3, "covered": ["a"], "missed": [], "feedback": "Good.", "follow_up": ""})
        return {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": text}]}}]}

    real_open, real_sleep, attempts = urllib.request.urlopen, time.sleep, []

    def busy(request, timeout):
        attempts.append(1)
        raise urllib.error.HTTPError(request.full_url, 503, "busy", {}, None)

    urllib.request.urlopen, time.sleep = busy, lambda _: None
    try:
        http(API, "test")
        raise AssertionError("expected ModelError")
    except ModelError:
        assert len(attempts) == 3
    urllib.request.urlopen, time.sleep = real_open, real_sleep

    http, client = fake, "test"
    bank = json.loads((HERE / "questions.json").read_text(encoding="utf-8"))
    companies = {q["company"] for q in bank if "rubric" in q}
    for company in companies:
        assert pick(load_questions(company)), company
    scored = next(q for q in bank if q.get("rubric", {}).get("scored"))
    unscored = next(q for q in bank if "rubric" in q and not q["rubric"]["scored"])
    records = run(client, [scored, unscored], ask=lambda _: "my answer")
    assert records[0]["grade"]["score"] == 3 and records[1]["grade"] is None
    assert run(client, [scored], ask=lambda _: "")[0]["grade"]["score"] == 0
    report(records)
    print(f"\nSelftest passed ({len(companies)} companies).")


if __name__ == "__main__":
    selftest() if "--selftest" in sys.argv else main()
