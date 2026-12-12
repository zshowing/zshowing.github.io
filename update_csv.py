import pandas as pd
import requests
import shutil
import datetime
import pytz
import os
import re
import io
from PIL import Image

IMAGE_BASE_DIR = './assets/acg-covers'
SAVE_PATHS = {
    'book': os.path.join(IMAGE_BASE_DIR, 'books'),
    'movie': os.path.join(IMAGE_BASE_DIR, 'movies'),
    'game': os.path.join(IMAGE_BASE_DIR, 'games')
}

DOUBAN_COOKIE = os.environ.get("DOUBAN_COOKIE", "").strip()
if not DOUBAN_COOKIE:
    raise RuntimeError("环境变量 DOUBAN_COOKIE 未设置，请在 GitHub Actions Secrets 或本地环境中配置。")

ck_match = re.search(r'(?:^|;\s*)ck=([^;]+)', DOUBAN_COOKIE)
DOUBAN_CK = ck_match.group(1).strip('"') if ck_match else ""

headers = {
  'Accept': '*/*',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8,zh-TW;q=0.7,ja;q=0.6',
  'Connection': 'keep-alive',
  'Cookie': DOUBAN_COOKIE,
  'Sec-Fetch-Dest': 'empty',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Site': 'none',
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'referer': 'https://m.douban.com/',
  'sec-ch-ua': '"Chromium";v="110", "Not A(Brand";v="24", "Google Chrome";v="110"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"macOS"',
}

loadtypes = ['movie', 'book', 'game']

def read_latest_data(csv_file):
    df_data = pd.read_csv(csv_file, header=0, nrows=1)
    return df_data

def sanitize_filename(filename):
    """清理文件名中的非法字符"""
    return re.sub(r'[\\/:*?"<>|]', '_', filename)

def download_and_convert_image(url, title, searchtype):
    """下载图片并统一转换为 jpg 格式"""
    folder = SAVE_PATHS.get(searchtype)
    if not os.path.exists(folder):
        os.makedirs(folder)
    
    safe_title = sanitize_filename(title)
    target_path = os.path.join(folder, f"{safe_title}.jpg")
    
    # 如果本地已存在该图片，则跳过下载
    if os.path.exists(target_path):
        return

    try:
        print(f"  -> 正在下载封面: {title}...")
        response = requests.get(url, headers=headers, timeout=20)
        response.raise_for_status()
        
        # 使用 Pillow 处理图片
        img = Image.open(io.BytesIO(response.content))
        if img.mode in ("RGBA", "P"):
            img = img.convert("RGB")
        
        img.save(target_path, "JPEG", quality=90)
        print(f"  -> 已保存至: {target_path}")
    except Exception as e:
        print(f"  -> 下载失败 [{title}]: {e}")

def save_data(csv_file, data):
	df = pd.read_csv(csv_file)
	new_df = pd.DataFrame([data])
	df = pd.concat([df, new_df], ignore_index=True)
	df.to_csv('your_csv_file.csv', index=False)

def read_website_data(latest_data, searchtype):
	found = False
	index = 0
	targettitle = latest_data.iloc[0]['title']
	data = []
	df = pd.read_csv('./_data/' + searchtype + 's.csv')
	isFirst = True
	while not found:
		url = (
    f"https://m.douban.com/rexxar/api/v2/user/1413857/interests"
    f"?type={searchtype}&status=done&start={index}&count=50&ck={DOUBAN_CK}&for_mobile=1"
)
		response = requests.request("GET", url, headers=headers)
		result = response.json()
		rows = result['interests']
		if len(rows) == 0:
			return []

		for row in rows:
			title = row['subject']['title']
			comment = row['comment']
			if 'rating' in row and row['rating'] is not None:
				mine = float(row['rating']['value'])
			else:
				mine = ""
			description = row['subject']['card_subtitle']
			link = row['subject']['url']
			picurl = row['subject']['cover_url']
			tags = ','.join(row['tags'])
			rating = row['subject']['rating']['value']
			date = row['create_time']
			# new_row = {'title': title, 'description': description, 'rating': rating, 'link': link, 'date': date, 'mine': mine, 'tags': tags, 'comment': comment, 'visibility': 'public', 'istop': False, 'istopmanga': False}
			print("Found ",title, description, rating, link, date, mine, tags, comment)
			if title == targettitle:
				found = True
				if isFirst:
					isFirst = False
					break
				shutil.copy('./_data/' + searchtype + 's.csv', './_data/' + searchtype + 's_backup.csv')
				df_new = pd.DataFrame(data, columns=df.columns)
				df_combined = pd.concat([df_new, df], ignore_index=True)
				df_combined.to_csv('./_data/' + searchtype + 's.csv', index=False)

				tz = pytz.timezone('Asia/Shanghai')
				now = datetime.datetime.now(tz)
				html = '<p style="font-size: 0.8em; color: #666">最后更新时间：{}</p>'.format(now.strftime('%Y-%m-%d %H:%M'))
				directory = './_includes'
				if not os.path.exists(directory):
					os.makedirs(directory)
				with open('./_includes/csv-update-date.html', 'w+') as f:
					f.write(html)
				break
			else:
				isFirst = False
				if searchtype == 'book':
					data.append([title, description, rating, link, date, mine, tags, comment, 'public', '', '', picurl])
				elif searchtype == 'game':
					data.append([title, description, rating, link, date, mine, tags, comment, 'public', '', picurl])
				elif searchtype == 'movie':
					data.append([title, description, rating, link, date, mine, tags, comment, 'public', '', '', '', picurl])
				download_and_convert_image(picurl, title, searchtype)
			index += 50

# 主函数
def main():
	for loadtype in loadtypes:
		latest_data = read_latest_data('./_data/' + loadtype + 's.csv')
		data = read_website_data(latest_data, loadtype)

if __name__ == '__main__':
    main()