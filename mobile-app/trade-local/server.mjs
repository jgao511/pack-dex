// Local preview only. The app and database never receive account passwords or cloud tokens.
import { createServer } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile, mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createTradeLab } from "./db.mjs";

const types = {".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css",".png":"image/png",".webp":"image/webp",".svg":"image/svg+xml",".json":"application/json",".webmanifest":"application/manifest+json",".mp3":"audio/mpeg"};
const secret = () => randomBytes(32).toString("hex");
const slots = ["A","B"];
const base = import.meta.dirname;

export async function startServers({ ports = [0,0] } = {}) {
  const config = await readFile(join(base, "public-config.json"), "utf8").then(JSON.parse).catch(() => null);
  const state = slots.map(slot => ({ slot, ticket:secret(), session:secret(), seed:null }));
  let starting, db;
  const servers = [];
  const links = [];
  const stop = async () => {
    for (const server of servers) { server.close(); server.closeAllConnections(); }
    await db?.close();
  };
  try {
    for (const [index, client] of state.entries()) {
      let origin;
      const server = createServer(async (req,res) => {
        function reply(code, content, type="application/json") {
          res.writeHead(code, {"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","X-Frame-Options":"DENY",
            "Content-Security-Policy": "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'none'; img-src 'self' data: https://assets.pack-dex.com https://www.pack-dex.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://assets.pack-dex.com " + (config?.url || "")});
          res.end(typeof content === "string" || Buffer.isBuffer(content) ? content : JSON.stringify(content));
        }
        const deny=()=>reply(403,{error:"Session not available."});
        try {
          if (!origin || "http://"+req.headers.host !== origin) return deny();
          const path = new URL(req.url,origin).pathname;
          if (req.method === "POST" && path === "/lab/api") {
            if (req.headers.origin !== origin || req.headers["content-type"] !== "application/json") return deny();
            const session = req.headers["x-trade-session"];
            if (!session || (session !== client.ticket && session !== client.session)) return deny();
            let body="";
            req.setEncoding("utf8");
            for await (const chunk of req) {
              body+=chunk;
              if(body.length > 8*1024*1024) return reply(413,{});
            }
            const {action,args={}}=JSON.parse(body);
            if (action === "connect" && session === client.ticket) {
              client.ticket = null;
              return reply(200, { session:client.session });
            }
            if (session !== client.session) return deny();
            if (action === "status") return reply(200, { slot:client.slot, registered:!!client.seed, ready:!!db, config:client.seed?null:config });
            if (action === "join") {
              if (client.seed || starting) return deny();
              if (!Array.isArray(args.collection) || !Array.isArray(args.wishlist) || !args.identity) return deny();
              if (state.some(x => x.seed?.identity === args.identity)) return reply(200,{error:"Use a different account in each window."});
              // Adding sample cards to a signed-in account must never change its pack history.
              const sample=args.identity==="sample-"+client.slot;
              const samplePacks=args.samplePacks===49 ? 49 : 50;
              const eligiblePacks=sample ? samplePacks : (args.eligiblePacks ?? 0);
              const packs=sample ? samplePacks : (args.packs ?? eligiblePacks);
              if (![packs,eligiblePacks].every(n=>Number.isInteger(n) && n>=0 && n<=2147483647)) return deny();
              client.seed={ id:randomUUID(), identity:args.identity, collection:sample?[]:args.collection,
                wishlist:sample?[]:args.wishlist, demo:sample||!!args.demo, packs, eligiblePacks };
              if (state.every(x=>x.seed)) {
                starting=createTradeLab(state.map(x=>x.seed),{extras:state.some(x=>x.seed.demo)});
                try {
                  db=await starting;
                  for(const c of state) c.seed={demo:c.seed.demo};
                } catch (err) {
                  starting=null;
                  for(const c of state) c.seed=null;
                  throw err;
                }
              }
              return reply(200,{ok:true});
            }
            if (!db) return reply(409,{error:"Waiting for the other window."});
            if (action === "read") return reply(200, { ...await db.read(index),
              label:"Local "+client.slot+(state.some(c=>c.seed.demo)?" · Sample cards":""), slot:"lab-"+client.slot });
            if (action === "wish") return reply(200,await db.wish(index,args,args.add));
            if (action === "pull") return reply(200,await db.addPull(index,args));
            return reply(200, await db.call(index,action,args));
          }
          if (req.method !== "GET") return deny();
          if (path === "/" || path === "/join.js") {
            return reply(200,await readFile(join(base,path === "/" ? "join.html":"join.js")),path === "/" ? types[".html"]:types[".js"]);
          }
          if (!db) return deny();
          const file = path.replace(/^\/(?:mobile-app\/)?/,"") || "index.html";
          if(!/^[\w.-]+(?:\/[\w.-]+)*$/.test(file) || file.split("/").some(x=>x.startsWith(".")))return deny();
          const name = file.startsWith("explore/") ? "index.html" : file;
          const type=types[extname(name)];
          if (!type) return reply(404,{});
          return reply(200,await readFile(join(base,"www",name)),type);
        } catch(e) {
          if (!res.headersSent) reply(e.code==="ENOENT"?404:500,{error:"Unable to complete local request."});
        }
      });
      servers.push(server);
      await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(ports[index],"127.0.0.1",resolve)});
      origin = "http://127.0.0.1:"+server.address().port;
      links.push(origin+"/#"+client.ticket);
    }
  } catch (e) { await stop(); throw e; }
  return { links, stop };
}

function openWindows(links) {
  const run = (file,args) => new Promise(resolve=>{
    const proc=spawn(file,args,{windowsHide:true,stdio:"ignore"});
    proc.once("error",()=>resolve(false));proc.once("exit",code=>resolve(code===0));
  });
  return run("powershell.exe",["-NoProfile","-File",join(base,"open-windows.ps1"),...links])
    .then(async ok=>{
      if (ok) return;
      // PowerShell script execution may be restricted. Use normal Edge/Chrome CLI
      // flags in that case. No changes to script policy or browser settings.
      const roots = [process.env["ProgramFiles(x86)"],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean);
      const browser = ["Microsoft/Edge/Application/msedge.exe","Google/Chrome/Application/chrome.exe"]
        .flatMap(name=>roots.map(dir=>join(dir,name))).find(file=>existsSync(file));
      if (browser) {
        const opened = await Promise.all(links.map(async (url,i)=>{
          const dir=await mkdtemp(join(tmpdir(),"PackDex-"));
          await mkdir(join(dir,"Default"));
          await writeFile(join(dir,"Default","Preferences"),JSON.stringify({credentials_enable_service:false,profile:{password_manager_enabled:false}}));
          return new Promise(resolve=>{
            const child=spawn(browser,["--no-first-run","--no-default-browser-check","--disable-sync","--disable-background-mode",
              "--user-data-dir="+dir, "--app="+url,"--window-size=426,810","--window-position="+(20+438*i)+",20"],{stdio:"ignore"});
            child.on("error",()=>resolve(false));
            child.once("spawn",()=>resolve(true));
            child.once("exit",()=>rm(dir,{recursive:true,force:true,maxRetries:2}).catch(()=>{}));
          });
        }));
        if (opened.every(Boolean)) return;
      }
      console.log("Using two browser tabs. For side-by-side viewing, move one to a new window and press Windows + Left or Right.");
      for (const url of links) await run("rundll32.exe",["url.dll,FileProtocolHandler",url]);
    });
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const lab=await startServers();
  console.log("PackDex local trading is running. Closing this terminal clears the test database.");
  if (process.platform==="win32" && process.argv.includes("--windows")) await openWindows(lab.links);
  else console.log("Open these private one-time links in separate windows:\n"+lab.links.join("\n"));
  process.once("SIGINT",async()=>{await lab.stop();process.exit(0)});
}
