from pathlib import Path
import collections, datetime, gzip, hashlib, json, shutil, subprocess

root=Path.cwd()
scratch=root/'.openai/.local/visible-perf'
out=root/'docs/execution/issue10-cloud/visible-perf'
base='d9fb17359346f1d61b6f3db1ae4684393ca9fe79'
sha=lambda b:hashlib.sha256(b).hexdigest()
read=lambda p:json.loads(Path(p).read_text())
write=lambda p,d:Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
assert subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()==base
assert not (out/'manifest.json').exists(), 'Refuse to overwrite a frozen evidence packet'
out.mkdir(parents=True,exist_ok=True)
copied=[]
def copy(src,dest,packed=False):
    src=Path(src);data=src.read_bytes();p=out/dest;p.parent.mkdir(parents=True,exist_ok=True)
    stored=gzip.compress(data,mtime=0) if packed else data
    if p.exists():assert p.read_bytes()==stored, 'Refuse to overwrite changed packet copy: '+dest
    else:p.write_bytes(stored)
    copied.append({'path':dest,'sourcePath':str(src),'sourceSha256':sha(data),'sourceBytes':len(data),'sha256':sha(p.read_bytes()),'bytes':p.stat().st_size,'encoding':'gzip' if packed else 'identity'})
    return p

source_paths=['src/scene.js','src/field-annotation-cache-v29.js','qa/field-annotation-cache-v29.test.mjs','assets/validation/field-annotation-cache-v29.json']
for path in source_paths:copy(root/path,'source/'+path)
for path in ['assets/validation/field-authoring-v24.json','assets/validation/field-decals-v23.json','assets/validation/standalone-v17.json']:copy(root/path,'evidence/'+Path(path).name)
for name in ['preflight.txt','preflight-mapped.txt','known-inputs.json','qa-after.txt','adjacent.txt','build-after.txt','probe-invalid-url.txt','native-pair.txt','matched-visual.txt','initial-context.txt','probe-before.txt','probe-after.txt']:copy(scratch/name,'evidence/logs/'+name)
for name in ['probe.cjs','native-pair.cjs','matched-visual.cjs','initial-context.cjs']:copy(scratch/name,'scripts/'+name)
for name in ['before-fix','qa-initial-worker-failure']:
    for p in sorted((scratch/name).iterdir()):copy(p,'evidence/history/'+name+'/'+p.name)
for name in ['probe-before','probe-after','native-pair','matched-visual','initial-context']:
    for p in sorted((scratch/name).iterdir()):
        packed=p.name=='result.json'
        copy(p,'evidence/'+name+'/'+p.name+('.gz' if packed else ''),packed)
review=Path('/workspace/scratch/1433fe7b14d1/issue10-review/field-annotation-cache-review.json')
copy(review,'evidence/source-qa-independent-review.json')
patch=subprocess.check_output(['git','diff','--','src/scene.js'])
(out/'scene-only.patch').write_bytes(patch)
copy(Path(__file__),'scripts/package-visible-perf.py')

standalone=read(root/'assets/validation/standalone-v17.json')
build_stale=[p for p,h in standalone['sourceSha256'].items() if not (root/p).is_file() or sha((root/p).read_bytes())!=h]
assert not build_stale
before_html=scratch/'before-main.html'
assert before_html.read_bytes()==subprocess.check_output(['git','show',base+':main.html'])
assert (scratch/'before-fix/scene.js').read_bytes()==subprocess.check_output(['git','show',base+':src/scene.js'])
tracked_src=subprocess.check_output(['git','ls-files','src'],text=True).splitlines()
unchanged=[]
for p in tracked_src:
    current=(root/p).read_bytes();old=subprocess.check_output(['git','show',base+':'+p])
    if current==old:unchanged.append({'path':p,'sha256':sha(current),'bytes':len(current)})
    else:assert p=='src/scene.js', 'Unexpected product change: '+p
qa=[]
for name in ['field-annotation-cache-v29','field-authoring-v24','field-decals-v23']:
    r=read(root/('assets/validation/'+name+'.json'))
    stale=[p for p,h in r['sourceSha256'].items() if sha((root/p).read_bytes())!=h]
    assert not stale
    qa.append({'path':'assets/validation/'+name+'.json','passed':r['passed'],'failed':r['failed'],'bindings':len(r['sourceSha256']),'stale':stale})

live=read(scratch/'native-pair/result.json')
visual=read(scratch/'matched-visual/result.json')
initial=read(scratch/'initial-context/result.json')
assert live['initialStatesEqual'] and initial['initialExact'] and initial['programBanksExact']
assert all(not r['errors'] for r in live['runs']+visual['runs']+initial['runs'])
assert all(r['physicalExact'] and r['pngExact'] for r in visual['comparisons'])
pair=[]
for before,after in zip(live['runs'][0]['phases'],live['runs'][1]['phases']):
    assert before['name']==after['name']
    camera_differences=[]
    for side in ['before','after']:
        def surfaces(r):
            return [{k:v.get(k)for k in ['kind','mini','host','active','rect']}|{'cameraPosition':v['stats']['cameraPosition'],'cameraTarget':v['stats']['cameraTarget'],'camera':v['stats']['camera'],'calls':v['stats']['calls'],'triangles':v['stats']['triangles']}for v in r[side]['views']]
        left,right=surfaces(before),surfaces(after)
        for a,b in zip(left,right):
            for key in ['cameraPosition','cameraTarget','camera']:
                if a[key]!=b[key]:camera_differences.append({'side':side,'host':a['host'],'property':key,'before':a[key],'after':b[key]})
        assert [{k:v for k,v in x.items()if k not in ['cameraPosition','cameraTarget','camera']}for x in left]==[{k:v for k,v in x.items()if k not in ['cameraPosition','cameraTarget','camera']}for x in right]
    pair.append({'phase':before['name'],'before':{'p50Ms':before['p50'],'p95Ms':before['p95'],'sampleCount':len(before['rawRafMs'])},'after':{'p50Ms':after['p50'],'p95Ms':after['p95'],'sampleCount':len(after['rawRafMs'])},'matchedVisibilitySizeCallsTriangles':True,'cameraSnapshotsExact':not camera_differences,'cameraDifferences':camera_differences})
actions=[{'action':name,'beforeMs':duration,'afterMs':live['runs'][1]['actions'][name]}for name,duration in live['runs'][0]['actions'].items()]
probes=[];profile_aggs=[]
for variant in ['before','after']:
    raw=read(scratch/f'probe-{variant}/result.json')
    assert not raw['errors']
    for p in raw['phases']:
        samples=sorted(p['rafMs']);a={o['id']:o for o in p['before']['state']['objects']};b={o['id']:o for o in p['after']['state']['objects']}
        moved=[key for key,old in a.items() if any(old.get(k)!=b[key].get(k)for k in ['x','y','z','rotation','physicsPosition','quaternion'])]
        probes.append({'variant':variant,'phase':p['name'],'p50Ms':samples[12],'p95Ms':samples[23],'sampleCount':len(samples),'objectsWithChangedPose':moved,'robotPreviewFrameDelta':p['after']['views'][0]['stats']['frames']-p['before']['views'][0]['stats']['frames'],'mainFrameDelta':p['after']['views'][1]['stats']['frames']-p['before']['views'][1]['stats']['frames']})
    profile=read_profile=json.loads(gzip.decompress((scratch/f'probe-{variant}/idle.cpuprofile.gz').read_bytes()))
    nodes={n['id']:n for n in profile['nodes']};sums=collections.defaultdict(float)
    for ident,delta in zip(profile['samples'],profile['timeDeltas']):sums[nodes[ident]['callFrame']['functionName']]+=delta/1000
    profile_aggs.append({'variant':variant,'startTime':profile['startTime'],'endTime':profile['endTime'],'samples':len(profile['samples']),'sampledSelfMsByFunction':dict(sorted(sums.items(),key=lambda x:-x[1]))})
selected=['getProgramInfoLog','getShaderInfoLog','texSubImage2D','clearRect','fillText','computeVertexNormals','(garbage collector)','(program)']
profile_comparison=[{'functionName':name,'beforeSampledSelfMs':profile_aggs[0]['sampledSelfMsByFunction'].get(name,0),'afterSampledSelfMs':profile_aggs[1]['sampledSelfMsByFunction'].get(name,0)}for name in selected]
visual_rows=[]
for before,after in zip(visual['runs'][0]['captures'],visual['runs'][1]['captures']):
    name=before['name'];imgs={}
    for kind in ['canvas','page']:
        a=scratch/f'matched-visual/before-{name}-{kind}.png';b=scratch/f'matched-visual/after-{name}-{kind}.png'
        assert a.read_bytes()==b.read_bytes()
        imgs[kind]={'exactBytes':True,'sha256':sha(a.read_bytes()),'bytes':a.stat().st_size,'before':'evidence/matched-visual/'+a.name,'after':'evidence/matched-visual/'+b.name}
    visual_rows.append({'name':name,'physicalExact':before['physicalSha256']==after['physicalSha256'],'physicalSha256':before['physicalSha256'],'images':imgs,'snapshotViewsEqual':before['snapshot']['views']==after['snapshot']['views']})
counter_deltas=[]
for r in visual['runs']:
    moving=next(c for c in r['captures']if c['name']=='moving-120-steps')
    counter_deltas.append({'variant':r['variant'],'delta':{name:moving['snapshot']['counts'][name]-count for name,count in r['beforeAdvance']['counts'].items()}})

analysis={
 'schemaVersion':1,'scope':'Bounded annotation invalidation repair; native cloud application evidence, not owner-GPU or full-release acceptance',
 'baselineCommit':base,'candidateCommit':None,'candidateSourceDigest':standalone['sourceDigest'],'candidateBuild':'isolated helper+scene/QA/map build; controller combined build is separate',
 'beforeHtml':{'sha256':sha(before_html.read_bytes()),'bytes':before_html.stat().st_size,'exactGitMainHtml':base},
 'afterHtml':{'sha256':standalone['htmlSha256'],'bytes':standalone['htmlBytes'],'sourceInputCount':len(standalone['sourceSha256']),'staleSourceBindings':build_stale},
 'defect':'Changes to any solid support pose invalidated all field annotation geometry/textures. Four passive cans move in the actual 10x10 stopped scene; the 95 annotations were unnecessarily recreated although actual ink samplers do not depend on these cans.',
 'fix':'Cache key uses exact line data plus only explicitly bound support objects and terrain required by legacy/malformed bindings. No identity caching; in-place geometry changes remain visible.',
 'preserved':{'unchangedTrackedSrcCount':len(unchanged),'physicsDtSensorRatesContactsMaterialsModelsUnchanged':True,'physicalStateReplayExact':True,'nativeImagesExact':True,'drawCountAndTriangleCountUnchanged':True},
 'qa':qa,'counterfactual':{'passed':0,'failed':1,'path':'evidence/history/before-fix/log.txt','meaningfulFailure':'unrelated motion must retain the real annotation mesh'},
 'environment':{'browser':live['browser'],'renderer':live['runs'][0]['renderer'],'viewport':live['viewport'],'dpr':live['dpr'],'cpu':live['cpu'],'logicalCpus':live['logicalCpus'],'node':subprocess.check_output(['node','--version'],text=True).strip(),'playwright':'1.62.1','sparticuzChromium':'158.0.0','load':[{k:r[k]for k in ['variant','hostLoadStart','hostLoadEnd']}for r in live['runs']]},
 'livePaired':{'sequence':'before then after, fresh context each, one browser; no deliberate physics/time/render substitutions','initialAuthoredExact':live['initialStatesEqual'],'initialAuthoredSha256':live['runs'][0]['initialSha256'],'fullInitialIncludingProgramBankSupplement':{'exact':initial['initialExact'],'programBanksExact':initial['programBanksExact'],'initialSha256':initial['runs'][0]['initialSha256'],'programSha256':initial['runs'][0]['programSha256'],'bank':initial['runs'][0]['initial']['robotProgramBank'],'activeMode':initial['runs'][0]['initial']['program']['mode']},'raf':pair,'actions':actions,'actionTimingBoundary':'Playwright action plus two real requestAnimationFrame acknowledgments, not isolated event handler or key latency','errors':[r['errors']for r in live['runs']]},
 'instrumentedProbe':{'method':'Separate earlier native run with draw/timing wrappers; all raw results retained, including worse after values; cannot pool with uninstrumented live pair','raf':probes,'selectedCpuSelfSamples':profile_comparison,'profileScope':'V8 1ms requested sampling interval. Sampled self time is not GPU duration; (program) cannot be attributed to GPU or JavaScript from this profile.'},
 'controlledVisual':{'method':visual['scope'],'clarification':'120 actual physics steps receive the commands produced by the real active Python UI program; this does not assert 120 independently clocked interpreter dispatches. Automatic dt=0 holds the image snapshots only in this separate diagnostic replay. Live A/B did not hold dt.','rows':visual_rows,'nativeCounterDeltaAcross120StepsAndCapture':counter_deltas,'errors':[r['errors']for r in visual['runs']]},
 'remainingLimits':['One live A/B pair and earlier instrumented pair under uncontrolled shared cloud load; no stable universal speedup or owner GPU target claimed.','Live idle-closed follows an orbit: residual camera damping differs between snapshots, despite identical native mouse input, viewport, DPR and visibility. This phase is retained and explicitly not called a strict camera-endpoint match; initial idle-open and running-open camera snapshots match exactly.','Actual stopped campus scene has passive moving cans, so it legitimately keeps main rendering; this fix does not freeze physics or suppress visible motion.','DPR1 and one perspective camera/viewport only in this extra native experiment; earlier DPR1.5/top measurements remain separate parent evidence.','Dynamic live screenshots have different elapsed physics poses; exact pixel equality belongs only to the explicitly controlled static/120-step replay.','Physical touch, owner acceptance, combined host gate/CI and publication are outside this isolated slice.'],
 'interpretation':'The unnecessary annotation/text/texture work is causally reproduced and removed with identical native images and physics state. One live sequence improved all captured frame/action medians; the earlier instrumented sequence is mixed. The retained evidence supports the bounded waste fix, not a general GPU acceleration promise.'
}
write(out/'analysis.json',analysis)
write(out/'profile-aggregates.json',profile_aggs)
write(out/'unchanged-product-sources.json',{'base':base,'files':unchanged})
write(out/'copied-file-provenance.json',{'copies':copied})
write(out/'source-handoff.json',{'baseCommit':base,'copyPaths':[{'path':p,'sha256':sha((root/p).read_bytes()),'bytes':(root/p).stat().st_size}for p in source_paths],'scenePatchSha256':sha(patch),'scenePatchApplyPolicy':'Import plus nextLinesKey only; do not overwrite concurrent camera/main work. Helper and QA are new files. Controller-owned surfaces/package/gates/current are excluded.','build':analysis['afterHtml'],'sourceDigest':standalone['sourceDigest'],'sourceReview':{'status':'PASS','receipt':'evidence/source-qa-independent-review.json','sha256':sha(review.read_bytes())},'nativeMeasurementReview':'PENDING_SEPARATE_DOCUMENTARY_REVIEW','commitAndRelease':'Controller owns combined commit, CI and release; no prospective SHA or PASS is claimed.'})
print(json.dumps({'packet':str(out),'copiedFiles':len(copied),'unchangedProductSources':len(unchanged),'initialProgramBanksExact':initial['programBanksExact'],'imagePairsExact':len(visual_rows)},ensure_ascii=False))
