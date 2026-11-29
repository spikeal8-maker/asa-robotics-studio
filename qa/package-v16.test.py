"""Negative release-gate checks. Fixtures are not rendering evidence."""
import copy
import importlib.util
from pathlib import Path
import unittest

ROOT=Path(__file__).resolve().parents[1]
def load(name):
    spec=importlib.util.spec_from_file_location(name.replace('-', '_'), ROOT/'qa'/f'{name}.py')
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
package=load('package-v16')
previous=load('package-v15')

class GpuReleaseGate(unittest.TestCase):
    def setUp(self):
        self.blobs={name:('test source '+name).encode() for name in ['src/field-decals-v16.js','src/scene.js','src/field-feedback-v12.js','src/field-image-surface-v13.js','qa/export-ground-gpu-v16.mjs','qa/gpu-depth-v16.py']}
        self.report={'passed':True,'api':'OpenGL ES 3.2 test fixture','renderer':'test fixture','depthBits':24,'browserWebGL':False,
                     'cases':[{'view':name,'inkPixels':500,'missingBefore':old,'missingAfter':0,'bodyPixels':200,'bodyPixelsChangedByDecals':0} for name,old in [('top',0),('oblique',139),('low',120),('far',35)]],
                     'sourceHashes':{p:package.digest(data) for p,data in self.blobs.items()}}
    def valid(self):return package.validate_gpu_depth_report(self.report,self.blobs.__getitem__)
    def test_valid_zero_loss_cases_are_accepted(self):self.assertIs(self.valid(),self.report)
    def test_a_single_missing_ink_pixel_blocks_release(self):
        self.report['cases'][2]['missingAfter']=1
        with self.assertRaises(RuntimeError):self.valid()
    def test_a_single_repainted_body_pixel_blocks_release(self):
        self.report['cases'][1]['bodyPixelsChangedByDecals']=1
        with self.assertRaises(RuntimeError):self.valid()
    def test_duplicate_view_cannot_replace_missing_view(self):
        self.report['cases'][3]['view']='top'
        with self.assertRaises(RuntimeError):self.valid()
    def test_unobserved_body_is_not_successful_occlusion(self):
        self.report['cases'][0]['bodyPixels']=0
        with self.assertRaises(RuntimeError):self.valid()
    def test_boolean_or_missing_pixel_counts_are_rejected(self):
        for bad in [False,None]:
            self.report['cases'][0]['missingAfter']=bad
            with self.assertRaises(RuntimeError):self.valid()
    def test_no_baseline_reproduction_is_not_regression_evidence(self):
        for case in self.report['cases']:case['missingBefore']=0
        with self.assertRaises(RuntimeError):self.valid()
    def test_native_gles_must_not_be_reported_as_browser_webgl(self):
        self.report['browserWebGL']=True
        with self.assertRaises(RuntimeError):self.valid()
    def test_changed_source_byte_blocks_release(self):
        self.blobs['src/scene.js']+=b'changed'
        with self.assertRaises(RuntimeError):self.valid()
    def test_missing_harness_provenance_blocks_release(self):
        self.report['sourceHashes'].pop('qa/gpu-depth-v16.py')
        with self.assertRaises(RuntimeError):self.valid()
    def test_historical_fabrication_whitelists_are_unchanged(self):
        self.assertEqual(package.AUTHOR_IDS,previous.AUTHOR_IDS)
        self.assertEqual(package.ROUND_FILES,previous.ROUND_FILES)
        self.assertEqual((package.AUTHOR_DIR,package.ROUND_DIR,package.WHEEL_DIR),(previous.AUTHOR_DIR,previous.ROUND_DIR,previous.WHEEL_DIR))

if __name__=='__main__':unittest.main()
