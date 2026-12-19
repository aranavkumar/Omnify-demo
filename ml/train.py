"""Build the demo from a fictional simulator. No arguments, imports of customer records or downloads."""
import json
import random
import tempfile
from datetime import datetime, timedelta
from pathlib import Path

import catboost as cb
import lightgbm as lgb
import numpy as np
import xgboost as xgb

ROOT = Path(__file__).resolve().parents[1]
SEED = 9147
TYPES = ['No Power Supply-Individual','No Power Supply-Area','Supply Issues',
         'Meter Management','Billing Matters','Emergency','Meter Reading']
SUB = [['Service connection','Fuse failure'],['Local feeder','Transformer interruption'],
       ['Low voltage','Voltage fluctuation'],['Display fault','Meter inspection'],
       ['Incorrect amount','Payment update'],['Sparking line','Exposed cable'],
       ['Reading check','Missed reading']]
OFFICES = ['Section Office','Meter Management Group','Billing Group']
SOURCES = ['Call Centre','Mobile Application','IVRS','Fuse Call Centre','Customer Care Centre',
           'Website','Chat Bot','Social Media','E-Mail','WhatsApp','Demo Safety Line']
AREAS = ['circle_name','division_name','sub_division_name','section_name']
PATHS = [[f'Demo Circle {1+i//8}', f'Demo Division {1+i//4:02}',
          f'Demo Subdivision {1+i//2:02}',f'Demo Section {i+1:02}'] for i in range(16)]
VOCAB = {'source':SOURCES,'category':['Domestic','Commercial','Agriculture','Industry'],
         'segment_rural_urban':['URBAN','RURAL'],
         **{name:list(dict.fromkeys(path[j] for path in PATHS)) for j,name in enumerate(AREAS)}}
COLS = ['hour','minute','second','weekday','day','previous',*VOCAB]
FLAGS = [[name,i] for name in ('source','category') for i in range(len(VOCAB[name]))]


def simulate(seed, days, start):
    """Each simulated day has a short outage burst and independent requests."""
    rng = random.Random(seed)
    rows = []
    for day in range(days):
        date = start + timedelta(days=day)
        section = (day * 7) % len(PATHS)
        for j in range(20):
            area = section if j < 4 else (day*3+j-4) % 16
            kind = 1 if j<4 else rng.choices(range(7),[27,6,18,16,18,6,9])[0]
            if j<4:
                stamp = date + timedelta(hours=5+day%2,minutes=j*2)
                source = [3,3,2,0][j]
                tariff = 0
            else:
                hour = rng.randrange(8,18) if kind in (3,4,6) else rng.randrange(24)
                stamp = date + timedelta(hours=hour,minutes=rng.randrange(60),seconds=rng.randrange(60))
                # Deliberate overlap between channels and labels, for human review.
                channels = [[0,2,3],[0,2,3],[1,7,9],[4,5,6],[5,8,6],[0,7,9],[1,4,8]]
                source = rng.choice(channels[kind]) if rng.random()<.88 else rng.randrange(10)
                # The fictional safety line also receives some ordinary supply calls.
                if (kind==5 and (j+day)%4) or (kind==2 and (j+day)%13==0):
                    source = 10
                tariff = rng.choices(range(4),[6,3,2,1])[0]
            if rng.random()<.07:
                kind=rng.randrange(7)
            variant = int((source+tariff)%2==0) ^ int(rng.random()<.17)
            office = [0,0,0,1,2,0,2][kind]
            hours = [4,8,14,42,26,2,32][kind]*rng.lognormvariate(.25*(area%2),.66)
            x = dict(complaint_date=stamp.date().isoformat(),complaint_time=stamp.time().isoformat(),
                     source=SOURCES[source],category=VOCAB['category'][tariff],
                     segment_rural_urban=VOCAB['segment_rural_urban'][area%2],**dict(zip(AREAS,PATHS[area])))
            if kind==5 and rng.random()<.65:
                x['reported_emergency']=True
            rows.append((stamp,x,kind,office,variant,round(hours,3)))
    rows.sort(key=lambda r:r[0])
    return rows


def matrix(rows):
    history={}; features=[]
    for stamp,x,*_ in rows:
        q=history.setdefault(x['section_name'],[])
        previous=sum(0<(stamp-t).total_seconds()<=600 for t in q)
        q.append(stamp)
        codes={k:v.index(x[k]) for k,v in VOCAB.items()}
        features.append([stamp.hour,stamp.minute,stamp.second,(stamp.weekday()+1)%7,stamp.day,previous,
                         *codes.values(),*(int(codes[k]==i) for k,i in FLAGS)])
    return np.array(features,dtype=np.float32)


def light_tree(node):
    if 'leaf_value' in node:
        return node['leaf_value']
    assert node['decision_type']=='<='
    return [node['split_feature'],node['threshold'],light_tree(node['left_child']),light_tree(node['right_child'])]


def xgb_tree(node):
    if 'leaf' in node:
        return float(np.float32(node['leaf']))
    kids={v['nodeid']:v for v in node['children']}
    return [int(node['split'][1:]), float(np.float32(node['split_condition'])),
            xgb_tree(kids[node['yes']]),xgb_tree(kids[node['no']])]


def light(X,y,objective,n=1,**extra):
    params=dict(objective=objective,learning_rate=.15,num_leaves=9,min_data_in_leaf=12,
                seed=SEED,num_threads=1,force_col_wise=True,deterministic=True,verbosity=-1,**extra)
    if n>1:
        params['num_class']=n
    fitted=lgb.train(params,lgb.Dataset(X,label=y),num_boost_round=22)
    trees=[light_tree(t['tree_structure']) for t in fitted.dump_model()['tree_info']]
    return dict(kind='lightgbm',base=[0]*n,trees=trees)


def pool(X,y):
    n=len(TYPES)
    cat=cb.CatBoostClassifier(iterations=32,depth=5,learning_rate=.18,random_seed=SEED,
                              thread_count=1,allow_writing_files=False,verbose=False)
    cat.fit(X,y)
    with tempfile.TemporaryDirectory() as tmp:
        f=Path(tmp)/'cat.json'
        cat.save_model(str(f),format='json')
        doc=json.loads(f.read_text())
    scale,bias=doc['scale_and_bias']
    trees=[[[[s['float_feature_index'],s['border']] for s in tree['splits'] or []],
             [v*scale for v in tree['leaf_values']]] for tree in doc['oblivious_trees']]
    boost=xgb.train(dict(objective='multi:softprob',base_score=.5,num_class=n,tree_method='hist',
                         max_depth=3,eta=.18,seed=SEED,nthread=1),
                    xgb.DMatrix(X,label=y,nthread=1),num_boost_round=22)
    return [dict(kind='catboost',base=bias,trees=trees),light(X,y,'multiclass',n),
            dict(kind='xgboost',base=[.5]*n,trees=[xgb_tree(json.loads(t)) for t in boost.get_dump(dump_format='json')])]


def main():
    # Separate simulations and seeds. Only the second is shipped as a complaint dataset.
    train=simulate(SEED,180,datetime(2030,1,1))
    X=matrix(train)
    y,office,variant,hours=map(np.asarray,zip(*(row[2:] for row in train)))
    heads=dict(office=light(X,office,'multiclass',len(OFFICES)),
               emergency=light(X,(y==5).astype(int),'binary'),
               median=light(X,np.log1p(hours),'quantile',alpha=.5),
               upper=light(X,np.log1p(hours),'quantile',alpha=.9),
               billing=light(X[y==4],(hours[y==4]>36).astype(int),'binary'))
    subtypes=[dict(parent=label,classes=SUB[i],tree=light(X[y==i],variant[y==i],'multiclass',2))
              for i,label in enumerate(TYPES)]
    model=dict(synthetic=True,seed=SEED,training_count=len(train),classes=TYPES,offices=OFFICES,
               features=dict(columns=COLS,flags=FLAGS,vocab=VOCAB,reference=np.median(X,axis=0).tolist()),
               paths=PATHS,subtypes=subtypes,heads=heads,pool=pool(X,y),
               routes=[int(np.bincount(office[y==i]).argmax()) for i in range(len(TYPES))])
    demo=simulate(SEED+1,5,datetime(2031,2,1))
    cases=[dict(intake=dict(complaint_id=f'DEMO-{i:03}',**x),
                expected=dict(type=TYPES[k],office=OFFICES[o],subtype=SUB[k][v],hours=h))
           for i,(_,x,k,o,v,h) in enumerate(demo,1)]
    assert len(cases)==100 and len({r['expected']['type'] for r in cases})==7
    (ROOT/'data/complaints.json').write_text(json.dumps(cases,indent=2)+'\n')
    (ROOT/'ml/synthetic.json').write_text(json.dumps(model,separators=(',',':'),allow_nan=False)+'\n')
    print('Trained on',len(train),'simulated examples and generated',len(cases),'independent demo complaints.')


if __name__=='__main__':
    main()
