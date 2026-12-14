#!/bin/sh
# يبني index.html من src.html بإدراج الشعار الرسمي (logo.jpg) بصيغة data URI
cd "$(dirname "$0")"
python3 -c "
import base64;s=open('src.html',encoding='utf-8').read()
d='data:image/jpeg;base64,'+base64.b64encode(open('logo.jpg','rb').read()).decode()
open('index.html','w',encoding='utf-8').write(s.replace('%%LOGO%%',d))"
