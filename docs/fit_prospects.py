"""Fits scripts/prospects-model.json: how college production predicted NFL draft position, 2019 to 2026.
Needs cfbfastR-data player_stats and rosters CSVs, and db_playerids.csv. Kept for reference; run by hand once a year."""
import csv,collections,math,sys,json
import numpy as np
F='/home/user/dynastyprocess/data/files/db_playerids.csv'
P4={'SEC','Big Ten','ACC','Big 12'}
pick={}
names={}
for x in csv.DictReader(open(F)):
    e=x['espn_id']
    if e not in('NA',''):
        pick[e]=(x['draft_year'],int(x['draft_ovr']) if x['draft_ovr'] not in('NA','','0') else 300)
def num(s):
    try:return float(s)
    except:return 0.
def season(y):
    ros={}
    for x in csv.DictReader(open(f'/tmp/cfb/r{y%100}.csv')):
        ros[x['athlete_id']]=x
    P=collections.defaultdict(lambda:collections.Counter());T=collections.defaultdict(lambda:collections.Counter());TG=collections.defaultdict(set);G=collections.defaultdict(set);info={}
    for x in csv.DictReader(open(f'/tmp/cfb/ps{y%100}.csv')):
        t=x['team'];g=x['game_id'];TG[t].add(g);td=x['touchdown_player_id']not in('NA','')
        def a(i,n,c,v):
            if i in('NA',''):return
            P[i][c]+=v;info[i]=(n,t,x['conference']);G[i].add(g)
        if x['reception_player_id']not in('NA',''):
            i=x['reception_player_id'];yd=num(x['reception_yds']);a(i,x['reception_player'],'rec',1);a(i,x['reception_player'],'recyd',yd);T[t]['recyd']+=yd
            if td and x['touchdown_player_id'] in(i,x['completion_player_id']):a(i,x['reception_player'],'rectd',1);T[t]['rectd']+=1;a(x['completion_player_id'],x['completion_player'],'patd',1)
        if x['completion_player_id']not in('NA',''):
            a(x['completion_player_id'],x['completion_player'],'cmp',1);a(x['completion_player_id'],x['completion_player'],'att',1);a(x['completion_player_id'],x['completion_player'],'payd',num(x['completion_yds']))
        if x['incompletion_player_id']not in('NA',''):a(x['incompletion_player_id'],x['incompletion_player'],'att',1)
        if x['interception_thrown_player_id']not in('NA',''):a(x['interception_thrown_player_id'],x['interception_thrown_player'],'att',1);a(x['interception_thrown_player_id'],x['interception_thrown_player'],'int',1)
        if x['rush_player_id']not in('NA',''):
            i=x['rush_player_id'];a(i,x['rush_player'],'car',1);a(i,x['rush_player'],'ruyd',num(x['rush_yds']));T[t]['ruyd']+=num(x['rush_yds'])
            if td and x['touchdown_player_id']==i:a(i,x['rush_player'],'rutd',1)
    out=[]
    for i,c in P.items():
        r=ros.get(i)
        if not r:continue
        pos={'FB':'RB'}.get(r['position'],r['position'])
        if pos not in('QB','RB','WR','TE'):continue
        n,t,conf=info[i];tg=len(TG[t]);gp=len(G[i])
        if tg<6 or gp<4:continue
        yr=int(r['year']) if r['year'] in '1234' else 4
        if yr<3:continue
        if {'QB':c['att']/tg<12,'RB':c['car']/tg<5,'WR':c['recyd']/tg<20,'TE':c['recyd']/tg<12}[pos]:continue
        w=num(r['weight'])or{'QB':215,'RB':205,'WR':195,'TE':245}[pos];h=num(r['height'])or 73
        ytm=c['recyd']/max(1,T[t]['recyd']);
        base=[1,conf in P4,yr==3,w/10,h]
        f={'QB':[c['payd']/gp,c['payd']/max(1,c['att']),c['patd']/max(1,c['att']),c['int']/max(1,c['att']),c['ruyd']/gp,c['cmp']/max(1,c['att'])],
           'RB':[c['ruyd']/gp,c['ruyd']/max(1,c['car']),c['rutd']/gp,c['rec']/gp,c['recyd']/gp],
           'WR':[c['recyd']/gp,ytm,c['rec']/gp,c['rectd']/gp,c['recyd']/max(1,c['rec'])],
           'TE':[c['recyd']/gp,ytm,c['rec']/gp,c['rectd']/gp]}[pos]
        out.append((i,n,t,conf,pos,yr,base+f,dict(c),gp))
    return out
S={y:season(y) for y in range(2018,2027)}
def tgt(i,y):
    d=pick.get(i)
    if d and d[0]==str(y+1):return -math.log(min(300,d[1]))
    return None if d and int(d[0])>y+1 else -math.log(300)
for pos in('QB','RB','WR','TE'):
    def ds(ys):
        X=[];Y=[];N=[]
        for y in ys:
            for r in S[y]:
                if r[4]!=pos:continue
                # stayed in school -> skip if he shows up the next year
                if y+1 in S and any(q[0]==r[0] for q in S[y+1]) and tgt(r[0],y) in(None,-math.log(300)):continue
                t=tgt(r[0],y)
                if t is None:continue
                X.append(r[6]);Y.append(t);N.append((r[1],r[2],r[4],y))
        return np.array(X,float),np.array(Y),N
    def fit(X,Y):
        m=X.mean(0);s=X.std(0);s[0]=1;m[0]=0;s[s==0]=1;Z=(X-m)/s;lam=np.eye(X.shape[1])*8;lam[0,0]=0
        b=np.linalg.solve(Z.T@Z+lam,Z.T@Y);return b,m,s
    X,Y,N=ds(range(2018,2025));b,m,s=fit(X,Y);Xt,Yt,Nt=ds([2025]);p=((Xt-m)/s)@b
    rk=lambda v:np.argsort(np.argsort(v))
    print(pos,'train',len(Y),'drafted',int((Y>-5.7).sum()),'holdout n',len(Yt),'spearman %.2f'%np.corrcoef(rk(p),rk(Yt))[0,1]);o=np.argsort(-p)[:14];print('  2026 class model top:',[(Nt[k][0],round(math.exp(-Yt[k]))) for k in o])
    X,Y,N=ds(range(2018,2026));b,m,s=fit(X,Y);cur=[r for r in S[2026] if r[4]==pos];p=((np.array([r[6] for r in cur],float)-m)/s)@b;o=np.argsort(-p)[:14];print('  2027:',[(cur[k][1],cur[k][2],cur[k][5],round(math.exp(-p[k]))) for k in o])
    json.dump({'b':b.tolist(),'m':m.tolist(),'s':s.tolist()},open(f'/tmp/fit/{pos}.json','w'))
