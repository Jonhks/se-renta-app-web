import json,subprocess
c=json.load(open('config'))['config']
changes=['ENV '+v.split('=',1)[0]+'='+json.dumps(v.split('=',1)[1]) for v in c['Env']]
changes+=['CMD '+json.dumps(c['Cmd']),'ENTRYPOINT '+json.dumps(c['Entrypoint']),'STOPSIGNAL SIGINT','EXPOSE 5432','HEALTHCHECK --interval=2s --timeout=2s --retries=10 CMD pg_isready -U postgres -h localhost']
subprocess.run(['docker','import',*[x for v in changes for x in ('-c',v)],'postgres.tar','ghcr.io/supabase/postgres:17.12.0.009'],check=True)
