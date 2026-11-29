"""Exercise the actual GLES 3 depth rasterizer, independent of Canvas fallback.

Uses EGL surfaceless Mesa; it does not automate or reconfigure a browser. The
geometry and polygon-offset parameters come from the production scene modules.
Run: python qa/gpu-depth-v16.py --output assets/validation/gpu-depth-v16.json
"""
import argparse, base64, ctypes as C, ctypes.util, hashlib, json, subprocess
from pathlib import Path
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--output',default='assets/validation/gpu-depth-v16.json');args=parser.parse_args()
data=json.loads(subprocess.check_output(['node','qa/export-ground-gpu-v16.mjs'],cwd=ROOT))
E=C.CDLL(ctypes.util.find_library('EGL'))
def egl(name,restype,types):
    f=getattr(E,name);f.restype=restype;f.argtypes=types;return f
ptr=C.c_void_p;I=C.c_int;U=C.c_uint;F=C.c_float
proc=egl('eglGetProcAddress',ptr,[C.c_char_p])
get_display=C.CFUNCTYPE(ptr,U,ptr,C.POINTER(I))(proc(b'eglGetPlatformDisplayEXT'))
display=get_display(0x31DD,None,None)
major,minor=I(),I()
assert egl('eglInitialize',U,[ptr,C.POINTER(I),C.POINTER(I)])(display,C.byref(major),C.byref(minor)), 'EGL initialization failed'
assert egl('eglBindAPI',U,[U])(0x30A0),'OpenGL ES API unavailable'
attributes=(I*17)(0x3033,1,0x3040,0x40,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3025,24,0x3026,0,0x3038)
config=ptr();count=I()
assert egl('eglChooseConfig',U,[ptr,C.POINTER(I),C.POINTER(ptr),I,C.POINTER(I)])(display,attributes,C.byref(config),1,C.byref(count)) and count.value
surface=egl('eglCreatePbufferSurface',ptr,[ptr,ptr,C.POINTER(I)])(display,config,(I*5)(0x3057,800,0x3056,600,0x3038))
context=egl('eglCreateContext',ptr,[ptr,ptr,ptr,C.POINTER(I)])(display,config,None,(I*3)(0x3098,3,0x3038))
assert context and surface and egl('eglMakeCurrent',U,[ptr,ptr,ptr,ptr])(display,surface,surface,context),'GLES 3 context failed'
def gl(name,restype,types):
    address=proc(name.encode());assert address,name
    return C.CFUNCTYPE(restype,*types)(address)
getstr=gl('glGetString',C.c_char_p,[U])
create_shader=gl('glCreateShader',U,[U]);source=gl('glShaderSource',None,[U,I,C.POINTER(C.c_char_p),C.POINTER(I)]);compile_shader=gl('glCompileShader',None,[U]);shader_iv=gl('glGetShaderiv',None,[U,U,C.POINTER(I)])
def shader(kind,text):
    s=create_shader(kind);encoded=C.c_char_p(text.encode());source(s,1,C.byref(encoded),None);compile_shader(s);ok=I();shader_iv(s,0x8B81,C.byref(ok));assert ok.value,'Shader compile failed';return s
program=gl('glCreateProgram',U,[])();attach=gl('glAttachShader',None,[U,U]);attach(program,shader(0x8B31,'#version 300 es\nlayout(location=0) in vec3 p; layout(location=1) in vec2 uv; uniform mat4 m; out vec2 t; void main(){t=uv;gl_Position=m*vec4(p,1.0);}'))
attach(program,shader(0x8B30,'#version 300 es\nprecision highp float; in vec2 t; uniform vec3 c; uniform sampler2D tex; uniform int textured; out vec4 outColor; void main(){float a=textured==1?texture(tex,vec2(t.x,1.0-t.y)).a:1.0;if(a<0.01)discard;outColor=vec4(c,a);}'))
gl('glLinkProgram',None,[U])(program);ok=I();gl('glGetProgramiv',None,[U,U,C.POINTER(I)])(program,0x8B82,C.byref(ok));assert ok.value,'Program link failed'
gl('glUseProgram',None,[U])(program)
loc=gl('glGetUniformLocation',I,[U,C.c_char_p]);m_loc,c_loc,t_loc=loc(program,b'm'),loc(program,b'c'),loc(program,b'textured')
enable=gl('glEnable',None,[U]);disable=gl('glDisable',None,[U]);depthmask=gl('glDepthMask',None,[C.c_ubyte]);offset=gl('glPolygonOffset',None,[F,F]);bind=gl('glBindBuffer',None,[U,U]);buffer=gl('glBufferData',None,[U,C.c_ssize_t,ptr,U]);attrib=gl('glVertexAttribPointer',None,[U,I,U,C.c_ubyte,I,ptr]);draw=gl('glDrawArrays',None,[U,I,I])
vao=U();gl('glGenVertexArrays',None,[I,C.POINTER(U)])(1,C.byref(vao));gl('glBindVertexArray',None,[U])(vao)
vbo=U();gl('glGenBuffers',None,[I,C.POINTER(U)])(1,C.byref(vbo));bind(0x8892,vbo)
for n in [0,1]:gl('glEnableVertexAttribArray',None,[U])(n)
attrib(0,3,0x1406,0,20,ptr(0));attrib(1,2,0x1406,0,20,ptr(12))
gl('glViewport',None,[I,I,I,I])(0,0,800,600);enable(0x0B71);gl('glDepthFunc',None,[U])(0x0203)
clear=gl('glClear',None,[U]);gl('glClearColor',None,[F,F,F,F])(.96,.96,.96,1)
read=gl('glReadPixels',None,[I,I,I,I,U,U,ptr]);pixels=np.empty((600,800,4),dtype=np.uint8)
def draw_mesh(mesh,color,depth=True,apply_offset=False,textured=False):
    p=np.asarray(mesh['positions'],dtype=np.float32).reshape(-1,3);uv=np.asarray(mesh.get('uv') or [0]*(len(p)*2),dtype=np.float32).reshape(-1,2)
    vertices=np.concatenate([p,uv],axis=1)
    if mesh.get('indices') is not None:vertices=vertices[np.asarray(mesh['indices'])]
    vertices=np.ascontiguousarray(vertices);buffer(0x8892,vertices.nbytes,vertices.ctypes.data,0x88E4)
    gl('glUniform3f',None,[I,F,F,F])(c_loc,*color);gl('glUniform1i',None,[I,I])(t_loc,int(textured));depthmask(int(depth))
    if apply_offset:enable(0x8037);offset(mesh['factor'],mesh['units'])
    else:disable(0x8037)
    draw(0x0004,0,len(vertices))
def render(view,floor_depth=True,apply_offset=True,body=False,label=False):
    depthmask(1);clear(0x4000|0x0100);matrix=np.asarray(view['matrix'],dtype=np.float32);gl('glUniformMatrix4fv',None,[I,I,C.c_ubyte,ptr])(m_loc,1,0,matrix.ctypes.data)
    draw_mesh(data['floor'],[.92,.92,.9],floor_depth)
    if body:draw_mesh(data['body'],[.9,.15,.08])
    draw_mesh(data['ribbon'],[.1,.12,.15],False,apply_offset)
    if label:
        draw_mesh(data['outline'],data['outline']['color'],False,True)
        texture=data['label']['texture'];raw=base64.b64decode(texture['data']);tex=U();gl('glGenTextures',None,[I,C.POINTER(U)])(1,C.byref(tex));gl('glBindTexture',None,[U,U])(0x0DE1,tex)
        for key in [0x2800,0x2801]:gl('glTexParameteri',None,[U,U,I])(0x0DE1,key,0x2601)
        gl('glTexImage2D',None,[U,I,I,I,I,I,U,U,ptr])(0x0DE1,0,0x1908,texture['width'],texture['height'],0,0x1908,0x1401,C.cast(C.c_char_p(raw),ptr))
        enable(0x0BE2);gl('glBlendFunc',None,[U,U])(0x0302,0x0303);draw_mesh(data['label'],data['label']['color'],False,True,True);disable(0x0BE2);gl('glDeleteTextures',None,[I,C.POINTER(U)])(1,C.byref(tex))
    read(0,0,800,600,0x1908,0x1401,pixels.ctypes.data);return pixels.copy()
results=[]
for view in data['views']:
    reference=render(view,floor_depth=False);old=render(view,apply_offset=False);fixed=render(view)
    ink=(reference[:,:,:3].max(axis=2)<60);count=int(ink.sum());assert count>80
    missing_old=int((ink&(old[:,:,:3].max(axis=2)>60)).sum());missing_new=int((ink&(fixed[:,:,:3].max(axis=2)>60)).sum())
    assert missing_new/max(1,count)<.005,(view['name'],missing_new,count)
    plain=render(view,body=True);marked=render(view,body=True,label=True);red=(plain[:,:,0]>180)&(plain[:,:,1]<70)&(plain[:,:,2]<50)
    changed=int((red&np.any(plain[:,:,:3]!=marked[:,:,:3],axis=2)).sum());assert changed==0,(view['name'],'ink shows through robot',changed)
    results.append({'view':view['name'],'inkPixels':count,'missingBefore':missing_old,'missingAfter':missing_new,'bodyPixels':int(red.sum()),'bodyPixelsChangedByDecals':changed})
assert sum(r['missingBefore'] for r in results)>30,'Baseline must reproduce the reported z-fighting'
sources=['src/field-decals-v16.js','src/scene.js','src/field-feedback-v12.js','src/field-image-surface-v13.js','qa/export-ground-gpu-v16.mjs','qa/gpu-depth-v16.py']
report={'passed':True,'api':getstr(0x1F02).decode(),'renderer':getstr(0x1F01).decode(),'depthBits':24,'cases':results,'browserWebGL':False,'note':'Native EGL/GLES rasterization of production geometry and depth settings; not a hardware-browser benchmark.','sourceHashes':{p:hashlib.sha256((ROOT/p).read_bytes()).hexdigest() for p in sources}}
out=ROOT/args.output;out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(report,ensure_ascii=False,indent=2))
