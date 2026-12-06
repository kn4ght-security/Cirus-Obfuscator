import vmTemplate from "./lph_vm_template.lua?raw";
import { RC4Runtime } from "./rc4_runtime.ts";
import type { Checksum512State } from "./types.ts";
import { RuntimeProtection, type ProtectionOptions } from "./runtime_protection.ts";

export class VMGenerator {
  public static generateVM(
    lphPayload: string,
    checksum512: Checksum512State,
    options?: ProtectionOptions & { customHeader?: string }
  ): string {
    const template = vmTemplate;
    let k3Runtime = RC4Runtime.generateK3Runtime();

    const protection = RuntimeProtection.build({
      enableAntiTamper: options?.enableAntiTamper ?? true,
      enableAntiHook: options?.enableAntiHook ?? true,
      enableAntiDump: options?.enableAntiDump ?? true,
      payloadLength: lphPayload.length,
      payloadText: lphPayload,
      words32: checksum512.words32
    });

    if (protection.prelude.length > 0) {
      k3Runtime = k3Runtime.replace(
        "function(k)",
        "function(k)" + protection.prelude
      );
      for (const tick of protection.ticks) {
        k3Runtime = k3Runtime.split(tick.anchor).join(tick.anchor + tick.insert);
      }
    }

    const tWords = checksum512.words32.join(",");
    const body = template
      .replace("__AZT_N3_PAYLOAD__", () => lphPayload)
      .replace("__AZT_K3_RUNTIME__", () => k3Runtime)
      .replace("__AZT_T_CHECKSUM512__", () => tWords);

    const header = options?.customHeader ?? "-- Protected by Cirus Obfuscator";
    return header + "\n" + body;
  }
}
