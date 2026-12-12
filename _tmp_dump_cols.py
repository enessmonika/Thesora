path=r'C:\xampp\htdocs\Thesora\database\backup\thesora_db_20261212_194039.sql'
import re
text=open(path,'r',encoding='utf-8',errors='ignore').read()
# show columns for users and students create table blocks
for table in ['users','students','lecturers']:
    m=re.search(r"CREATE TABLE `"+table+r"` \((.*?)\) ENGINE", text, re.S)
    if m:
        # extract column lines
        cols=[]
        for line in m.group(1).splitlines():
            line=line.strip().rstrip(',')
            if line.startswith('`'):
                cols.append(line.split('`')[1])
        print('DUMP_'+table+'_COLS='+','.join(cols))
# count rows roughly by number of tuples
for table in ['users','students','lecturers','thesis_submissions']:
    m=re.search(r"INSERT INTO `"+table+r"` VALUES (.*?);\n", text, re.S)
    if m:
        # rough count of '),('
        chunk=m.group(1)
        n=chunk.count('),(')+1 if chunk.strip() else 0
        print('DUMP_'+table+'_ROWS~='+str(n))
