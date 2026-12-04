#!/usr/bin/env python3
"""Check transcription comparison for theatre line selection."""
import importlib.util
import sys
from pathlib import Path
from opencc import OpenCC
from pypinyin import lazy_pinyin, Style

sys.argv = [sys.argv[0]]
spec = importlib.util.spec_from_file_location('sing_qa', Path(__file__).with_name('sing_qa.py'))
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)
qa.convert, qa.lazy_pinyin, qa.Style = OpenCC('t2s'), lazy_pinyin, Style
assert qa.compare('你等我一下！', '你等我一下。', '一')['text_pass']
assert qa.compare('你等我一下！', '你等我一下啊。', '一')['text_pass']
assert not qa.compare('你等我一下！', '你等我一下啊啊。', '一')['text_pass']
assert not qa.compare('你等我一下！', '你等我一夏。', '下')['text_pass']
assert not qa.compare('你等我一下！', 'sings 你等我一下。', '一')['text_pass']
assert not qa.compare('你等我一下！', '唱你等我一下。', '一')['text_pass']
assert qa.compare('我能过去吗？', '我能過去嗎？', '能')['text_pass']
assert qa.compare('我八点去学校。', '我8点去学校。', '八')['text_pass']
assert qa.compare('我有二十块钱。', '我有20块钱。', '二')['text_pass']
assert qa.compare('这只鸡很好。', '这只机很好。', '只')['text_pass']
print('singing transcript comparisons pass')
