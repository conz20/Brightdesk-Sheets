'use strict';
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const EXPECTED_RUNTIME_REVISION='5ffc3637f27af1cf74f57394a81a1096106adc48';
const EXPECTED_ONEDNN_REVISION='4db284662a37cf46401655b5ee99391d9de52c00';
function sha256File(filePath){return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');}
function verifyNativeVoiceRuntime({directory,platform=process.platform}){
 if(typeof directory!=='string'||!path.isAbsolute(directory))throw new TypeError('The native voice runtime directory must be an absolute path.');
 const manifestPath=path.join(directory,'voice-runtime-manifest.json');
 if(!fs.existsSync(manifestPath))throw new Error('The native voice runtime manifest is missing: '+manifestPath);
 const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
 if(manifest.version!==1||manifest.runtimeRevision!==EXPECTED_RUNTIME_REVISION||manifest.oneDNNRevision!==EXPECTED_ONEDNN_REVISION||manifest.platform!==platform||!Array.isArray(manifest.files)||manifest.files.length<4)throw new Error('The staged native voice runtime manifest does not match the pinned build.');
 const names=new Set();
 for(const entry of manifest.files){
  if(!entry||typeof entry.name!=='string'||path.basename(entry.name)!==entry.name||!/^[a-f0-9]{64}$/u.test(entry.sha256)||names.has(entry.name))throw new Error('The native voice runtime manifest contains an invalid file record.');
  names.add(entry.name);const filePath=path.join(directory,entry.name);let stats;
  try{stats=fs.statSync(filePath);}catch{throw new Error('A file listed in the native voice runtime manifest is missing: '+entry.name);}
  if(!stats.isFile()||stats.size<=0||sha256File(filePath)!==entry.sha256)throw new Error('A native voice runtime file failed its SHA-256 check: '+entry.name);
 }
 const executable=platform==='win32'?'brightdesk-voice-native-host.exe':'brightdesk-voice-native-host';
 if(!names.has(executable))throw new Error('The native voice executable is missing from the staged runtime.');
 if(!names.has('LICENSE-ONEDNN.txt')||!names.has('THIRD-PARTY-PROGRAMS-ONEDNN.txt'))throw new Error('The native voice runtime is missing required oneDNN legal notices.');
 const pattern=platform==='win32'?/^dnnl\.dll$/i:platform==='darwin'?/^libdnnl.*\.dylib(?:\.\d+)*$/i:/^libdnnl\.so(?:\.\d+)*$/i;
 if(![...names].some(name=>pattern.test(name)))throw new Error('The matching oneDNN dynamic library is missing from the native voice runtime.');
 if([...names].some(name=>/\.(?:vfr|vfrm|pth|onnx)$/i.test(name)))throw new Error('Model weights must not be bundled in the Brightdesk installer.');
 return Object.freeze({directory,platform,runtimeRevision:manifest.runtimeRevision,oneDNNRevision:manifest.oneDNNRevision,fileCount:manifest.files.length});
}
// The installer carries Brightdesk Voice's dictation pack, the backup for Sheets' own dictation.
function verifyDictationPack({directory}){
 if(typeof directory!=='string'||!path.isAbsolute(directory))throw new TypeError('The native voice runtime directory must be an absolute path.');
 const pack=path.join(directory,'dictation');
 for(const part of ['runtime','model']){
  const folder=path.join(pack,part);let names=[];
  try{names=fs.readdirSync(folder);}catch{throw new Error('The Brightdesk Voice dictation pack is missing its '+part+' folder: '+folder);}
  if(!names.some(name=>{const stats=fs.statSync(path.join(folder,name));return stats.isFile()&&stats.size>0;}))throw new Error('The Brightdesk Voice dictation '+part+' folder is empty: '+folder);
 }
 return Object.freeze({directory:pack});
}
if(require.main===module){const directory=path.resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--'))||path.join(__dirname,'..','release','voice-native-host'));try{const result=verifyNativeVoiceRuntime({directory});console.log('Verified the Brightdesk Voice native runtime: '+result.fileCount+' files, '+result.platform+', RVC '+result.runtimeRevision);if(process.argv.includes('--dictation')){verifyDictationPack({directory});console.log('Verified the Brightdesk Voice dictation pack.');}}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={EXPECTED_ONEDNN_REVISION,EXPECTED_RUNTIME_REVISION,sha256File,verifyDictationPack,verifyNativeVoiceRuntime};
