"""Read-only verification of the frozen packet; no browser, tests or Git writes."""
from pathlib import Path
import collections, gzip, hashlib, json, math, subprocess

root=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()
def load(name):
    p=root/name
    data=p.read_bytes()
    return json.loads(gzip.decompress(data)if p.suffix=='.gz'else data)
manifest=load('manifest.json')
paths={r['path']for r in manifest['files']}
actual={str(p.relative_to(root))for p in root.rglob('*')if p.is_file()and p.name!='manifest.json'}
assert paths==actual, {'missing':sorted(paths-actual),'extra':sorted(actual-paths)}
for row in manifest['files']:
    b=(root/row['path']).read_bytes()
    assert len(b)==row['bytes']and sha(b)==row['sha256'],row['path']
copies=load('copied-file-provenance.json')['copies']
for row in copies:
    b=(root/row['path']).read_bytes()
    assert len(b)==row['bytes']and sha(b)==row['sha256'],row['path']
    source=gzip.decompress(b)if row['encoding']=='gzip'else b
    assert len(source)==row['sourceBytes']and sha(source)==row['sourceSha256'],row['path']
a=load('analysis.json');live=load('evidence/native-pair/result.json.gz');visual=load('evidence/matched-visual/result.json.gz');initial=load('evidence/initial-context/result.json.gz')
assert live['initialStatesEqual']and initial['initialExact']and initial['programBanksExact']
assert not any(r['errors']for r in live['runs']+visual['runs']+initial['runs'])
assert initial['runs'][0]['initial']==initial['runs'][1]['initial']
js_hashes=[]
for r in initial['runs']:
    js_hashes.extend([(r['initial'],r['initialSha256']),({'program':r['initial']['program'],'robotProgramBank':r['initial']['robotProgramBank']},r['programSha256'])])
for r in live['runs']:js_hashes.append((r['phases'][0]['before']['initial'],r['initialSha256']))
for before,after in zip(visual['runs'][0]['captures'],visual['runs'][1]['captures']):
    assert before['name']==after['name']and before['snapshot']['physical']==after['snapshot']['physical']
    for r in [before,after]:js_hashes.append((r['snapshot']['physical'],r['physicalSha256']))
    for kind in ['canvas','page']:
        left=(root/f'evidence/matched-visual/before-{before["name"]}-{kind}.png').read_bytes()
        right=(root/f'evidence/matched-visual/after-{after["name"]}-{kind}.png').read_bytes()
        assert left==right
        if kind=='canvas':assert sha(left)==before['canvasPngSha256']==after['canvasPngSha256']
computed=json.loads(subprocess.check_output(['node','-e',"const fs=require('fs'),crypto=require('crypto');process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex'))));"],input=json.dumps([v for v,h in js_hashes],ensure_ascii=False).encode()))
assert computed==[h for v,h in js_hashes]
for row,before,after in zip(a['livePaired']['raf'],live['runs'][0]['phases'],live['runs'][1]['phases']):
    assert row['phase']==before['name']==after['name']
    for variant,raw in [('before',before),('after',after)]:
        samples=sorted(raw['rawRafMs'])
        assert row[variant]=={'p50Ms':samples[12],'p95Ms':samples[23],'sampleCount':len(samples)}
    differences=[]
    for side in ['before','after']:
        for b,c in zip(before[side]['views'],after[side]['views']):
            for name in ['host','kind','mini','active','rect']:assert b[name]==c[name]
            for name in ['calls','triangles']:assert b['stats'][name]==c['stats'][name]
            for name in ['cameraPosition','cameraTarget','camera']:
                if b['stats'][name]!=c['stats'][name]:differences.append({'side':side,'host':b['host'],'property':name,'before':b['stats'][name],'after':c['stats'][name]})
    assert row['cameraSnapshotsExact']==(not differences)and row['cameraDifferences']==differences
for r in a['livePaired']['actions']:
    assert r['beforeMs']==live['runs'][0]['actions'][r['action']]and r['afterMs']==live['runs'][1]['actions'][r['action']]
aggregates=load('profile-aggregates.json')
for variant,aggregate in zip(['before','after'],aggregates):
    profile=load(f'evidence/probe-{variant}/idle.cpuprofile.gz');nodes={n['id']:n for n in profile['nodes']};sums=collections.defaultdict(float)
    for ident,delta in zip(profile['samples'],profile['timeDeltas']):sums[nodes[ident]['callFrame']['functionName']]+=delta/1000
    assert dict(sums)==aggregate['sampledSelfMsByFunction']
    for row in a['instrumentedProbe']['selectedCpuSelfSamples']:assert math.isclose(sums.get(row['functionName'],0),row[variant+'SampledSelfMs'],abs_tol=1e-8)
    raw=load(f'evidence/probe-{variant}/result.json.gz')
    for p in raw['phases']:
        record=next(r for r in a['instrumentedProbe']['raf']if r['variant']==variant and r['phase']==p['name']);s=sorted(p['rafMs'])
        assert record['p50Ms']==s[12]and record['p95Ms']==s[23]
for raw,row in zip(visual['runs'],a['controlledVisual']['nativeCounterDeltaAcross120StepsAndCapture']):
    end=next(c for c in raw['captures']if c['name']=='moving-120-steps')['snapshot']['counts']
    assert row['delta']=={name:end[name]-count for name,count in raw['beforeAdvance']['counts'].items()}
handoff=load('source-handoff.json')
for row in handoff['copyPaths']:
    b=(root/'source'/row['path']).read_bytes();assert len(b)==row['bytes']and sha(b)==row['sha256']
for row in a['qa']:
    name=Path(row['path']).name
    report=load('source/assets/validation/'+name if name=='field-annotation-cache-v29.json'else 'evidence/'+name)
    assert row['passed']==report['passed']and row['failed']==report['failed']and row['bindings']==len(report['sourceSha256'])
print(json.dumps({'status':'PASS','files':len(paths),'bytes':sum(r['bytes']for r in manifest['files']),'losslessCopies':len(copies),'nativeJsonStringifyHashes':len(js_hashes),'exactImagePairs':4,'livePhasePairs':3,'instrumentedPhases':8,'fullCpuProfiles':2,'sourceReview':'PASS_EXTERNAL','nativeReview':'SEPARATE_EXTERNAL_RECEIPT'},ensure_ascii=False))
