"""Normalization shared by the offline fit and inference."""
import re
import unicodedata


def fold(text: str) -> str:
    text = unicodedata.normalize('NFD', text.casefold().replace('đ', 'd'))
    return ''.join(c for c in text if not unicodedata.combining(c))


def normalize(text: str) -> str:
    return ' '.join(re.findall(r'[a-z0-9]+', fold(text)))
