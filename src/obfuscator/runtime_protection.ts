// File This Create by AZT Service : https://discord.gg/RneWWcMvG2
//
// RuntimeProtection — commercial-style runtime layer injected into the K3 VM
// bootstrap:
//   1. Anti-tamper  : payload length / pool integrity checked at boot and on a
//                     rolling tick while constants are decoded.
//   2. Anti-hook    : detects executor hook bridges (hookfunction / newcclosure
//                     / replaceclosure / debug.sethook) by identity probing.
//   3. Anti-dump   : neutralizes string.dump / loadstring / debug.getinfo on
//                     the runtime environment; violations terminate through the
//                     existing k[126] error sink with a garbage (Luraph-style)
//                     payload instead of a readable message.
//
// Everything is keyed under hidden numeric table slots (129..133) so the
// protection logic has no readable identifiers in the emitted VM.

export interface ProtectionOptions {
  enableAntiTamper?: boolean;
  enableAntiHook?: boolean;
  enableAntiDump?: boolean;
  payloadLength?: number;
  payloadText?: string;
  words32?: number[];
}

export interface ProtectionBundle {
  prelude: string;
  ticks: { anchor: string; insert: string }[];
}

export class RuntimeProtection {
  public static build(options: ProtectionOptions): ProtectionBundle {
    const antiTamper = options.enableAntiTamper !== false;
    const antiHook = options.enableAntiHook !== false;
    const antiDump = options.enableAntiDump !== false;
    const payloadLength = options.payloadLength ?? 0;
    const payloadText = options.payloadText ?? "";
    const words = options.words32 ?? [0x415a5435];

    // Byte fingerprint (sum + xor) of the raw payload; recomputed at runtime
    // over k.N3 so a single flipped byte trips the sink. Integer-only math
    // stays exact in both JavaScript doubles and the Luau/Lua runtime.
    let byteSum = 0;
    let byteXor = 0;
    for (let i = 0; i < payloadText.length; i++) {
      const b = payloadText.charCodeAt(i) & 255;
      byteSum = (byteSum + b) >>> 0;
      byteXor = byteXor ^ b;
    }

    const parts: string[] = [];

    // ---- hidden state slots ------------------------------------------------
    parts.push("k[132]=" + Math.floor(payloadLength % 4294967296) + ";");
    parts.push("k[133]=0;");
    parts.push("k[134]=" + (byteSum >>> 0) + ";");
        parts.push("k[135]=" + byteXor + ";");
    parts.push("k[136]=function()",
      "local m={};",
      "local z=(k.t[1] or 0);",
      "for i=1,64 do m[i]=string.char((((z*i*2654435761)+(i*131))%256)); end;",
      "return table.concat(m);",
      "end;");

    // ---- anti-tamper: static payload + constant-pool integrity -------------
    if (antiTamper) {
      parts.push(
        "k[130]=function()",
        "local n=k.N3;",
        'if type(n)~="string" or #n<16 then k[126](k[136](),0); return; end;',
        "local bx=bit32 and bit32.bxor or function(a,b) return a~b; end;",
        "local s=0; local x=0;",
        "for i=1,#n do local b=string.byte(n,i); s=(s+b)%4294967296; x=bx(x,b); end;",
        "if s~=k[134] or x~=k[135] then k[126](k[136](),0); return; end;",
        "local q=k.d3;",
        'if type(q)~="table" or next(q)==nil then k[126](k[136](),0); return; end;',
        'if type(k.t)~="table" or #k.t<1 then k[126](k[136](),0); end;',
        "end;"
      );
    }

    // ---- anti-hook: identity probes on executor hook bridges ---------------
    if (antiHook) {
      parts.push(
        "k[129]=function()",
        'local g=(getfenv and getfenv(0)) or _G or _ENV or {};',
        "local bad=0;",
        'local names={"hookfunction","hookfunc","replaceclosure","newcclosure","newclosure"};',
        "for i=1,#names do",
        "local f=rawget(g,names[i]);",
        'if type(f)=="function" then',
        "local ok,r=pcall(f,print);",
        'if ok and type(r)=="function" and r~=print then bad=bad+1; end;',
        "end;",
        "end;",
        'local d=rawget(g,"debug");',
        'if type(d)=="table" and type(d.gethook)=="function" then',
        "local h=d.gethook();",
        'if h~=nil and h~="" then bad=bad+1; end;',
        "end;",
        "if bad>=2 then",
        'k[126](k[136]()..bad,0);',
        "end;",
        "end;"
      );
    }

    // ---- anti-dump: kill dumpers / loaders / debug introspection ----------
    if (antiDump) {
      parts.push(
        'local g=(getfenv and getfenv(0)) or _G or _ENV or {};',
        'if type(g.string)=="table" then',
        "g.string.dump=function(...)",
        "local z=(k.t[2] or 0);",
        "local m={};",
        "for i=1,10 do m[i]=string.char((z+i*7)%256); end;",
        "k[126](k[136](),0);",
        "end;",
        "end;",
        'g.loadstring=function() k[126](k[136](),0); end;',
        'if type(g.debug)=="table" then',
        'g.debug.getinfo=function() return nil; end;',
        'g.debug.info=function() return "?"; end;',
        "end;"
      );
    }

    // ---- boot-time integrity pass (anti-hook stays deferred to ticks) ------
    if (antiTamper) {
      parts.push("if k[130] then k[130](); end;");
    }

    // ---- rolling tick used by the VM dispatch / constant decoder ----------
    if (antiTamper || antiHook) {
      parts.push(
        "k[131]=function()",
        "k[133]=(k[133]+1)%37;",
        "if k[133]==0 then",
        (antiHook ? "k[129]();" : ""),
        (antiTamper ? "k[130]();" : ""),
        "end;",
        "end;"
      );
    }

    const ticks: { anchor: string; insert: string }[] = [];
    if (antiTamper || antiHook) {
      ticks.push({ anchor: "f=f+4;", insert: "k[131]();" });
      ticks.push({ anchor: "local m=k[90](c);", insert: "k[131]();" });
    }

    return { prelude: parts.join(" "), ticks };
  }
}
