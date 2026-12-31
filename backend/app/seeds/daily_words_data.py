"""Daily speaking words loader across Days 1-60."""

from typing import Dict, List

from app.seeds.daily_words_1_30 import DAILY_WORDS_1_TO_30
from app.seeds.daily_words_31_60 import DAILY_WORDS_31_TO_60


def _rw(word: str, phonetic: str, pos: str, en: str, ta: str, example: str) -> dict:
    return {
        "word": word,
        "phonetic": phonetic,
        "pos": pos,
        "en": en,
        "ta": ta,
        "example_sentence": example,
        "example_tamil": None,
    }


RESERVE_DAILY_WORDS = [
    _rw("speak up", "/spiːk ʌp/", "phrase", "To voice your thoughts clearly so people hear you.", "தயங்காமல் தெளிவாகப் பேசுதல்", "Please speak up whenever something feels unclear."),
    _rw("meaningful", "/ˈmiː.nɪŋ.fəl/", "adjective", "Important, sincere, and useful in real life.", "அர்த்தமுள்ள", "A short meaningful chat beats ten hurried texts."),
    _rw("calmly", "/ˈkɑːm.li/", "adverb", "In a relaxed, peaceful, unhurried manner.", "அமைதியாக", "Answer each interview question calmly."),
    _rw("everyday", "/ˈev.ri.deɪ/", "adjective", "Common and ordinary in daily routine.", "அன்றாட", "Practice everyday sentences before rare idioms."),
    _rw("helpful", "/ˈhelp.fəl/", "adjective", "Providing useful support or guidance.", "உதவியான", "Her polite explanation was very helpful."),
    _rw("remember", "/rɪˈmem.bər/", "verb", "Keep something clearly in mind for recall.", "நினைவில் வைத்தல்", "Remember to review tough words twice weekly."),
    _rw("patiently", "/ˈpeɪ.ʃənt.li/", "adverb", "Calmly without getting annoyed by delays.", "பொறுமையுடன்", "Listen patiently before forming your reply."),
    _rw("courage", "/ˈkɜːr.ɪdʒ/", "noun", "Willingness to try even when feeling shy.", "துணிச்சல்", "Speaking out loud daily builds quiet courage."),
    _rw("polite", "/pəˈlaɪt/", "adjective", "Respectful and courteous in tone and words.", "மரியாதையான", "Polite requests open cooperative conversations."),
    _rw("improve", "/ɪmˈpruːv/", "verb", "Get steadily stronger and smoother.", "மேம்படுத்துதல்", "Listening to your voice helps clarity improve."),
]

DAILY_EXTRA_WORDS = {**DAILY_WORDS_1_TO_30, **DAILY_WORDS_31_TO_60}
