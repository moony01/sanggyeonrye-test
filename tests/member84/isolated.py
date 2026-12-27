"""Only run against the disposable container created by run.sh. No live secrets."""
from pathlib import Path
import concurrent.futures, datetime, hashlib, json, os, re, secrets, subprocess, sys, uuid
import jwt

db, stage = sys.argv[1:]
assert __debug__ and re.fullmatch('[0-9a-f]{64}',db)
assert subprocess.check_output(['docker','inspect','--format','{{.HostConfig.NetworkMode}}:{{index .Config.Labels "sgt.qa.disposable"}}:{{.HostConfig.ReadonlyRootfs}}',db]).strip()==b'none:84-db:true'
def sql(query, expected=None):
    r=subprocess.run(['docker','exec','-i',db,'psql','-XqAt','-h','/tmp/sgt-test','-U','postgres','-d','postgres','-v','VERBOSITY=sqlstate','-v','ON_ERROR_STOP=1','-f','-'],text=True,input=query,capture_output=True)
    if expected:
        assert r.returncode and expected in r.stderr, (expected, r.returncode, r.stderr[-110:])
    else:
        assert r.returncode==0, r.stderr[-160:]
    return r.stdout.strip()
def read(p):return Path(p).read_text()
def digest(value):return hashlib.sha256(value.encode()).hexdigest()
def uid(n):return str(uuid.UUID(int=n))
def sid(n):return str(uuid.UUID(int=n+100))
def acl():
    return sql("""SELECT jsonb_agg(jsonb_build_array(c.relname,c.relacl,c.relrowsecurity,c.relforcerowsecurity,
    has_table_privilege('anon',c.oid,'TRUNCATE'),has_table_privilege('authenticated',c.oid,'TRUNCATE')) order by c.relname)
    FROM pg_class c WHERE c.oid IN ('public.kft_comments'::regclass,'public.sgt_comments'::regclass);""")
if stage=='init':
    sql("""
    CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
    CREATE ROLE authenticator LOGIN NOINHERIT; GRANT anon,authenticated TO authenticator;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claims',true),'')::jsonb$$;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT (auth.jwt()->>'sub')::uuid$$;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email_confirmed_at timestamptz,banned_until timestamptz,deleted_at timestamptz,is_anonymous boolean DEFAULT false);
    CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz);
    """ +read('integration.sql').split(r'\ir ')[0]+read('57-preserve-deleted-parent.sql')+'\n'+read('../../db_schema/sgt_tables.sql')+'\n'+read('../sgt-before48.sql')+'\n'+read('../../db_schema/sgt_comment_permissions.sql')+"""
    GRANT TRUNCATE ON TABLE public.sgt_comments,public.kft_comments TO anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon,authenticated,service_role;
    """)
    original=acl()
    assert all(x[-2:]==[True,True] for x in json.loads(original))
    for n in range(1,6):
        sql(f"INSERT INTO auth.users VALUES('{uid(n)}',now(),null,null,false); INSERT INTO auth.sessions VALUES('{sid(n)}','{uid(n)}',null);")
    sql(f"UPDATE auth.sessions SET not_after=now() WHERE id='{sid(3)}'; UPDATE auth.users SET banned_until=now()+interval '1 day' WHERE id='{uid(4)}'; UPDATE auth.users SET email_confirmed_at=NULL WHERE id='{uid(5)}';")
    sql(read('../../db_schema/member84/prepare.sql'))
    assert original==acl()
    print('PASS 57 legacy ACL unchanged, TRUNCATE 4/4 retained, additive prepare')
    sys.exit(0)
assert stage=='rpc'
prior_acl=acl()
assert sql("""SELECT count(*) FROM pg_proc p WHERE pronamespace='public'::regnamespace AND proname LIKE 'moony48_%'
    AND p.prosecdef AND has_function_privilege('authenticated',p.oid,'EXECUTE')
    AND has_function_privilege('anon',p.oid,'EXECUTE')=(right(proname,5)='_list')""")=='10'
sql("SET ROLE authenticated; SELECT * FROM moony84_private.comments;",'42501')
bridges={k:secrets.token_hex(32) for k in ('live','qa','invalid')}
def rpc(op,payload,n=0,scope='live',deny=None,session=None):
    headers=['Content-Type: application/json']
    if scope:headers.append('X-Moony-Bridge: '+bridges[scope])
    if n:
        claims=dict(role='authenticated',sub=uid(n),session_id=sid(session or n),exp=4000000000)
        headers.append('Authorization: Bearer '+jwt.encode(claims,os.environ['PGRST_JWT_SECRET'],algorithm='HS256'))
    body=json.dumps(dict(p_input=payload),ensure_ascii=False)
    config=''.join('header = "'+h+'"\n' for h in headers)+'data = '+json.dumps(body,ensure_ascii=False)+'\n'
    r=subprocess.run(['docker','exec','-i',db,'curl','--max-time','6','-sS','--config','-','-w','\n%{http_code}','http://127.0.0.1:3000/rpc/moony48_'+op],input=config,capture_output=True,text=True)
    assert r.returncode==0,op
    data,code=r.stdout.rsplit('\n',1)
    result=json.loads(data)
    if deny:
        assert int(code)>=400 and result.get('code')==deny,(op,code,result.get('code'))
    else:
        assert code=='200',(op,code,result.get('code'))
        return result
def save(name,result):
    if 'MEMBER84_EVIDENCE' in os.environ:
        d=Path(os.environ['MEMBER84_EVIDENCE'])
        assert d.is_dir() and not (d.stat().st_mode & 0o077)
        (d/(name+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
for scope in ('live','qa'):
    sql(f"INSERT INTO moony84_private.bridges(scope,digest) VALUES('{scope}',decode('{digest(bridges[scope])}','hex'));")
rpc('profile_open',{},1,deny='42501')
sql("UPDATE moony84_private.bridges SET enabled=true;")
for s,n,session in [(None,1,None),('invalid',1,None),('live',1,2),('live',3,None),('live',4,None),('live',5,None),('qa',1,None)]:
    rpc('profile_open',{},n,s,'42501',session)
rpc('sgt_list',{},0,'qa','42501')
sql(f"INSERT INTO moony84_private.qa_permits VALUES(decode('{digest(uid(1))}','hex'),now()+interval '1 hour');")
assert rpc('profile_open',{},1,'qa')=={'nickname':None,'revision':0}
rpc('profile_save',{'nickname':'QA only','revision':0},1,'qa')
for n in (1,2):
    assert rpc('profile_open',{},n)=={'nickname':None,'revision':0}
    assert rpc('profile_save',{'nickname':' Member'+str(n)+' ','revision':0},n)=={'nickname':'Member'+str(n),'revision':1}
    rpc('profile_save',{'nickname':'Overwrite','revision':0},n,deny='PT409')
for nickname in ['','\u200b','<bad>','a\u202e','x'*21,'ab\ncd']:
    rpc('profile_save',{'nickname':nickname,'revision':1},1,deny='22023')
print('PASS PostgREST headers, valid sessions, expiry, bans, unverified account, split QA permits, revision and nickname validation')
def mode(a,src,dest,scope='live'):
    sql(f"SELECT moony84_private.change_mode('{scope}','{a}','{src}','{dest}');")
def key(a,n):return n if a=='sgt' else str(n)
def create(a,n,parent,text='First member',ticket=None,deny=None,scope='live',nick=None):
    return rpc(a+'_create',dict(nickname=nick or 'Member'+str(n),content=text,parent_id=None if parent is None else key(a,parent),submission_id=ticket or str(uuid.uuid4())),n,scope,deny)
def old(a):
    t='sgt_comments' if a=='sgt' else 'kft_comments'
    return f"INSERT INTO public.{t}(nickname,password,content,face_type) VALUES('Prior','legacy-fixture','Existing parent','unknown') RETURNING id;"
def rows(data):
    items=data['comments']+data.get('replies',[])
    assert all(not {'owner_id','author_id','password','scope','submission_id'}.intersection(x) for x in items)
    return {int(x['id']):x for x in items}
def legacy(a):
    return 'sgt_comments' if a=='sgt' else 'kft_comments'
def run(a):
    t=legacy(a)
    k='_sgt' if a=='sgt' else ''
    guest='BEGIN; SET LOCAL ROLE anon; '
    root=int(sql(guest+old(a)+'COMMIT;'))
    reply=int(sql(guest+f"INSERT INTO public.{t}(nickname,password,content,face_type,parent_id) VALUES('Prior child','legacy-fixture','Existing reply','unknown',{root}) RETURNING id;COMMIT;"))
    old_manage=lambda i:f"SELECT update{k}_comment({i},'legacy-fixture','Old edit');"
    assert sql(guest+old_manage(reply)+'ROLLBACK;')=='t'
    sql(f"BEGIN; SELECT moony84_private.cutover('{a}'); ROLLBACK;")
    assert sql(guest+old_manage(reply)+'ROLLBACK;')=='t'
    sql(f"SELECT moony84_private.cutover('{a}');")
    sql(guest+old(a)+'ROLLBACK;','42501')
    sql(guest+old_manage(reply)+'ROLLBACK;','42501')
    sql(guest+f"SELECT delete{k}_comment({reply},'legacy-fixture');ROLLBACK;",'42501')
    create(a,1,None,deny='42501')
    mode(a,'recovery','member')
    ticket=str(uuid.uuid4())
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        saved=list(pool.map(lambda _:create(a,1,None,ticket=ticket),range(2)))
    assert saved[0]==saved[1]
    member=int(saved[0]['id'])
    create(a,1,None,text='Other',ticket=ticket,deny='22023')
    child=int(create(a,2,member,'Another owner reply')['id'])
    cross=int(create(a,1,root,'Member reply on existing parent')['id'])
    create(a,2,child,deny='22023')
    create(a,1,None,nick='Forged',deny='42501')
    rpc(a+'_update',dict(id=key(a,member),content='Wrong'),2,deny='42501')
    rpc(a+'_delete',dict(id=key(a,child)),1,deny='42501')
    rpc(a+'_update',dict(id=key(a,root),content='Wrong'),1,deny='42501')
    assert sql(guest+old_manage(member)+f"SELECT delete{k}_comment({cross},'legacy-fixture');ROLLBACK;")=='f\nf'
    q={'anchor':key(a,cross)}
    snapshots=[rpc(a+'_list',q,n) for n in (0,1,2)]
    expected=[(root,None,'Prior','Existing parent',0),(reply,root,'Prior child','Existing reply',0),(member,None,'Member1','First member',1),(child,member,'Member2','Another owner reply',2),(cross,root,'Member1','Member reply on existing parent',1)]
    for n,data in enumerate(snapshots):
        records=rows(data)
        for i,p,who,text,owner in expected:
            item=records[i]
            assert item['id']==key(a,i)
            assert (item['nickname'],item['content'],item['mine'],item['parent_id'])==(who,text,n!=0 and n==owner,key(a,p) if p else None)
    save(a+'-member',snapshots[0]);save(a+'-owner',snapshots[1])
    mode(a,'member','recovery')
    create(a,1,None,deny='42501')
    rpc(a+'_update',dict(id=key(a,member),content='Blocked'),1,deny='42501')
    rpc(a+'_delete',dict(id=key(a,member)),1,deny='42501')
    recovered=[rpc(a+'_list',q,n) for n in (0,1,2)]
    assert snapshots==recovered
    save(a+'-recovery',recovered[0])
    mode(a,'recovery','member')
    rpc(a+'_update',dict(id=key(a,member),content='Updated'),1)
    rpc(a+'_delete',dict(id=key(a,member)),1)
    after=rows(rpc(a+'_list',q,2))
    assert after[member]['content']=='' and after[child]['mine'] and after[child]['parent_id']==key(a,member)
    mode(a,'member','recovery')
    assert prior_acl==acl()
    print('PASS',a,'legacy rollback, switch, idempotent create, parent, owner, old RPC denial, guest/owner recovery equality, reopen, safe delete')
run('sgt')
assert sql('BEGIN; SET LOCAL ROLE anon; '+old('kpop')+'ROLLBACK;').isdigit()
print('PASS partial switch, other legacy route writable and unchanged')
run('kpop')
for a in ('sgt','kpop'):
    assert not rows(rpc(a+'_list',{},1,'qa'))
    rpc(a+'_list',{},2,'qa','42501')
    rpc(a+'_list',{},1,None,'42501')
    mode(a,'recovery','member','qa')
    first=int(create(a,1,None,'Private original',scope='qa',nick='QA only')['id'])
    second=int(create(a,1,first,'Private reply',scope='qa',nick='QA only')['id'])
    assert rows(rpc(a+'_list',{},1,'qa'))[second]['mine']
    mode(a,'member','recovery','qa')
    assert rows(rpc(a+'_list',{},1,'qa'))[second]['parent_id']==key(a,first)
    assert all('Private' not in c['content'] for c in rows(rpc(a+'_list',{},1)).values())
    sql(f"DELETE FROM moony84_private.receipts WHERE scope='qa' AND app='{a}'; DELETE FROM moony84_private.comments WHERE scope='qa' AND app='{a}';")
sql("DELETE FROM moony84_private.qa_permits")
rpc('profile_open',{},1,'qa','42501')
print('PASS QA access by approved UID only, split lists and storage, no access after allowlist removal')
print('PASS end, legacy grants identical')
