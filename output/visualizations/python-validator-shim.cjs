'use strict';
const cp=require('node:child_process');
const original=cp.spawnSync;
cp.spawnSync=function(command,...args){return original.call(this,command==='python3'?'C:\\Python314\\python.exe':command,...args)};
require('node:module').syncBuiltinESMExports();
