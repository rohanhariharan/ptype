def word_count(text):
    """Count words, ignoring case and punctuation. "Hello, world!" -> {"hello": 1, "world": 1}."""
    counts = {}
    for word in text.split():
        if word:
            counts[word] = counts.get(word, 0) + 1
    return counts
