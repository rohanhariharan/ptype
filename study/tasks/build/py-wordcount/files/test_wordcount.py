from wordcount import word_count

assert word_count("Hello, world!") == {"hello": 1, "world": 1}
assert word_count("the the cat") == {"the": 2, "cat": 1}
assert word_count("") == {}
assert word_count("A a, A!") == {"a": 3}
print("ok")
