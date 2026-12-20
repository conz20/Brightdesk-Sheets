'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const test=require('node:test');
const {EXPECTED_ONEDNN_REVISION,EXPECTED_RUNTIME_REVISION,verifyNativeVoiceRuntime}=require('../scripts/verify-native-voice-runtime');
function makeRuntime(platform='linux',extra=[]){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'brightdesk-sheets-voice-'));
 const executable=platform==='win32'?'brightdesk-voice-native-host.exe':'brightdesk-voice-native-host';
 const library=platform==='win32'?'dnnl.dll':platform==='darwin'?'libdnnl.3.dylib':'libdnnl.so.3';
 const rows=[[executable,'native host'],[library,'oneDNN library'],['LICENSE-ONEDNN.txt','Apache-2.0'],['THIRD-PARTY-PROGRAMS-ONEDNN.txt','notices'],...extra].map(([name,data])=>{fs.writeFileSync(path.join(directory,name),data);return{name,sha256:crypto.createHash('sha256').update(data).digest('hex')};});
 fs.writeFileSync(path.join(directory,'voice-runtime-manifest.json'),JSON.stringify({version:1,runtimeRevision:EXPECTED_RUNTIME_REVISION,oneDNNRevision:EXPECTED_ONEDNN_REVISION,platform,arch:platform==='darwin'?'universal2':'x64',files:rows}));
 return directory;
}
test('accepts complete Windows, macOS and Linux native runtime resource sets',()=>{for(const platform of ['win32','darwin','linux']){const dir=makeRuntime(platform);try{const result=verifyNativeVoiceRuntime({directory:dir,platform});assert.equal(result.fileCount,4);assert.equal(result.oneDNNRevision,EXPECTED_ONEDNN_REVISION);}finally{fs.rmSync(dir,{recursive:true,force:true});}}});
test('rejects a modified oneDNN runtime library',()=>{const dir=makeRuntime();try{fs.appendFileSync(path.join(dir,'libdnnl.so.3'),'tampered');assert.throws(()=>verifyNativeVoiceRuntime({directory:dir,platform:'linux'}),/SHA-256/);}finally{fs.rmSync(dir,{recursive:true,force:true});}});
test('rejects model weights in installer resources',()=>{const dir=makeRuntime('linux',[['voice.vfrm','model weights']]);try{assert.throws(()=>verifyNativeVoiceRuntime({directory:dir,platform:'linux'}),/Model weights must not be bundled/);}finally{fs.rmSync(dir,{recursive:true,force:true});}});
test('rejects a mismatched source revision',()=>{const dir=makeRuntime();try{const file=path.join(dir,'voice-runtime-manifest.json');const m=JSON.parse(fs.readFileSync(file,'utf8'));m.runtimeRevision='0'.repeat(40);fs.writeFileSync(file,JSON.stringify(m));assert.throws(()=>verifyNativeVoiceRuntime({directory:dir,platform:'linux'}),/does not match the pinned build/);}finally{fs.rmSync(dir,{recursive:true,force:true});}});
