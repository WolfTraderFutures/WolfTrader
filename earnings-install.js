"use strict";
// Optional dependency: a failed Yahoo setup must never take the portal offline.
const {spawnSync}=require("node:child_process"),path=require("node:path");
const cwd=__dirname,venv=path.join(cwd,".earnings-venv");
const py=path.join(venv,process.platform==="win32"?"Scripts/python.exe":"bin/python");
function run(program,args){return spawnSync(program,args,{cwd,stdio:"inherit",timeout:180000}).status===0;}
if(!run(py,["-c","import yfinance, pandas"])){
 if(!run(process.env.EARNINGS_PYTHON||"python3",["-m","venv",venv])||
    !run(py,["-m","pip","install","--disable-pip-version-check","-r","earnings-requirements.txt"])){
  console.warn("Optional Yahoo adapter setup unavailable; XOOMAR fallback remains usable.");
 }
}
