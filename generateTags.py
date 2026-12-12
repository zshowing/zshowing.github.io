#!/usr/bin/env python3

'''
tag_generator.py
Based on Long Qian's Jekyll tag generator for GitHub Pages (no plugins required).
'''

import glob
import os

post_dir = 'blog/_posts/'
draft_dir = '_drafts/'
tag_dir = 'tag/'

filenames = glob.glob(post_dir + '*.md') + glob.glob(draft_dir + '*.md')

total_tags = set()
for filename in filenames:
    with open(filename, 'r', encoding='utf-8') as f:
        in_front_matter = False
        in_tags = False
        for line in f:
            stripped = line.strip()
            if stripped == '---':
                if not in_front_matter:
                    in_front_matter = True
                    continue
                else:
                    break
            if not in_front_matter:
                continue

            if in_tags:
                if stripped.startswith('-'):
                    tag = stripped[1:].strip().strip('"\'')
                    if tag:
                        total_tags.add(tag)
                    continue
                else:
                    in_tags = False

            if stripped.startswith('tags:'):
                rest = stripped[len('tags:'):].strip()
                if not rest:
                    in_tags = True
                elif rest.startswith('[') and rest.endswith(']'):
                    for item in rest[1:-1].split(','):
                        tag = item.strip().strip('"\'')
                        if tag:
                            total_tags.add(tag)
                else:
                    for item in rest.split():
                        tag = item.strip().strip('"\'')
                        if tag:
                            total_tags.add(tag)

os.makedirs(tag_dir, exist_ok=True)
for old_tag in glob.glob(os.path.join(tag_dir, '*.md')):
    os.remove(old_tag)

for tag in sorted(total_tags):
    tag_filename = os.path.join(tag_dir, tag.replace(' ', '_') + '.md')
    write_str = (
        '---\n'
        'layout: tagpage\n'
        f'title: "Tag: {tag}"\n'
        f'tag: {tag}\n'
        'robots: noindex\n'
        '---\n'
    )
    with open(tag_filename, 'w', encoding='utf-8') as f:
        f.write(write_str)

print("Tags generated, count:", len(total_tags))
