import { ASTRCRuntime } from "./ast_rcruntime.ts";
import { IRCompiler } from "./ir.ts";
import { LuauLexer } from "./lexer.ts";
import { LuauParser } from "./parser.ts";
import { ConstantPoolBuilder, R4Statics } from "./rc4_statics.ts";
import type { Checksum512State, ChunkNode, IRProto, ObfuscatorConfig } from "./types.ts";
import { VMGenerator } from "./vm_generator.ts";

export interface ObfuscationProgressEvent {
  stage:
    | "INGEST"
    | "LEXER"
    | "PARSER"
    | "CHECKSUM"
    | "AST_RC4"
    | "IR_CFG"
    | "PAYLOAD"
    | "VM_BUILD"
    | "COMPLETE"
    | "ERROR";
  level: "info" | "success" | "warn" | "error";
  progress: number;
  message: string;
  elapsedMs: number;
  metrics?: Record<string, string | number>;
}

export interface CirusObfuscationOutput {
  code: string;
  elapsedMs: number;
  stats: {
    inputBytes: number;
    outputBytes: number;
    tokenCount: number;
    statementCount: number;
    constantPoolSize: number;
    irInstructionCount: number;
    protoCount: number;
    payloadLength: number;
    sha256Preview: string;
    checksum512Words: number[];
  };
}

function yieldWorker(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function countProtos(proto: IRProto): { instructions: number; protos: number } {
  let instructions = proto.instructions.length;
  let protos = 1;
  for (const child of proto.protos) {
    const sub = countProtos(child);
    instructions += sub.instructions;
    protos += sub.protos;
  }
  return { instructions, protos };
}

const utf8Encoder = new TextEncoder();

export class CirusObfuscatorEngine {
  public static async obfuscateWithProgress(
    source: string,
    config: Partial<ObfuscatorConfig> & { fileName?: string },
    onProgress: (event: ObfuscationProgressEvent) => void
  ): Promise<CirusObfuscationOutput> {
    const startTime = performance.now();
    const getElapsed = () => performance.now() - startTime;

    const inputBytes = utf8Encoder.encode(source).length;
    const lineCount = source.split(/\r?\n/).length;
    const seed = config.seed ?? 0x415a5435;
    const enableAntiTamper = config.enableAntiTamper ?? true;
    const enableAntiHook = config.enableAntiHook ?? true;
    const enableAntiDump = config.enableAntiDump ?? true;

    onProgress({
      stage: "INGEST",
      level: "info",
      progress: 8,
      message: `Ingested ${config.fileName || "inline_script.luau"} (${inputBytes.toLocaleString()} bytes, ${lineCount.toLocaleString()} lines).`,
      elapsedMs: getElapsed(),
      metrics: { inputBytes, lineCount, seedHex: `0x${(seed >>> 0).toString(16).toUpperCase()}` },
    });
    await yieldWorker();

    // Stage 1: Lexical Analysis
    const lexer = new LuauLexer(source);
    const tokens = lexer.tokenize();
    onProgress({
      stage: "LEXER",
      level: "info",
      progress: 22,
      message: `Lexical analysis complete: ${tokens.length.toLocaleString()} Luau tokens extracted.`,
      elapsedMs: getElapsed(),
      metrics: { tokenCount: tokens.length },
    });
    await yieldWorker();

    // Stage 2: AST Parsing
    const parser = new LuauParser(tokens);
    const ast: ChunkNode = parser.parseChunk();
    onProgress({
      stage: "PARSER",
      level: "info",
      progress: 38,
      message: `AST synthesis complete: ${ast.body.length.toLocaleString()} top-level statements parsed.`,
      elapsedMs: getElapsed(),
      metrics: { statementCount: ast.body.length },
    });
    await yieldWorker();

    // Stage 3: 512-bit Checksum & Constant Pool Initialization
    const checksum512: Checksum512State = await R4Statics.generateChecksum512(
      `CIRUS_OBFUSCATOR:${seed}:${source.length}`,
      seed
    );
    const constantPool = new ConstantPoolBuilder(checksum512.words32);
    onProgress({
      stage: "CHECKSUM",
      level: "info",
      progress: 50,
      message: `Initialized 512-bit state digest (${checksum512.sha256Hex.slice(0, 16)}...) and lazy constant pool.`,
      elapsedMs: getElapsed(),
      metrics: { sha256Prefix: checksum512.sha256Hex.slice(0, 16) },
    });
    await yieldWorker();

    // Stage 4: AST RC4 Runtime Encryption
    const astRuntime = new ASTRCRuntime(constantPool);
    const { encryptedASTBytes } = astRuntime.encryptRuntimeAST(ast, checksum512);
    const constantCount = constantPool.getEntries().length;
    onProgress({
      stage: "AST_RC4",
      level: "info",
      progress: 64,
      message: `Encrypted runtime AST (${encryptedASTBytes.length.toLocaleString()} bytes) with ${constantCount.toLocaleString()} lazy constants.`,
      elapsedMs: getElapsed(),
      metrics: {
        encryptedASTBytes: encryptedASTBytes.length,
        constantPoolSize: constantCount,
      },
    });
    await yieldWorker();

    // Stage 5: IR & CFG Compilation
    const irCompiler = new IRCompiler(seed);
    const rootProto: IRProto = irCompiler.compileChunkToIR(ast, constantPool.getEntries());
    const serializedIR = irCompiler.serializeIRHeader(rootProto);
    const { instructions: irInstructionCount, protos: protoCount } = countProtos(rootProto);
    onProgress({
      stage: "IR_CFG",
      level: "info",
      progress: 78,
      message: `Compiled ${irInstructionCount.toLocaleString()} polymorphic VM opcodes across ${protoCount.toLocaleString()} function proto(s).`,
      elapsedMs: getElapsed(),
      metrics: { irInstructionCount, protoCount, serializedIRBytes: serializedIR.length },
    });
    await yieldWorker();

    // Stage 6: LPH Payload Encoding
    const { lphPayload } = R4Statics.encodeFullLPHPayload(
      constantPool,
      encryptedASTBytes,
      serializedIR,
      checksum512,
      seed ^ 0x9e3779b9
    );
    onProgress({
      stage: "PAYLOAD",
      level: "info",
      progress: 90,
      message: `Encoded LPH bytecode container (${lphPayload.length.toLocaleString()} bytes).`,
      elapsedMs: getElapsed(),
      metrics: { payloadLength: lphPayload.length },
    });
    await yieldWorker();

    // Stage 7: Polymorphic VM Assembly + Runtime Protections
    const activeProtections = [
      enableAntiTamper ? "Anti-Tamper" : null,
      enableAntiHook ? "Anti-Hook" : null,
      enableAntiDump ? "Anti-Dump" : null,
    ].filter(Boolean);

    const code = VMGenerator.generateVM(lphPayload, checksum512, {
      enableAntiTamper,
      enableAntiHook,
      enableAntiDump,
      customHeader: "-- Protected by Cirus Obfuscator",
    });

    const outputBytes = utf8Encoder.encode(code).length;
    const elapsedMs = getElapsed();

    onProgress({
      stage: "VM_BUILD",
      level: "info",
      progress: 97,
      message: `Assembled polymorphic Luau VM (${activeProtections.length ? activeProtections.join(", ") : "Core VM only"}).`,
      elapsedMs,
      metrics: { outputBytes },
    });
    await yieldWorker();

    onProgress({
      stage: "COMPLETE",
      level: "success",
      progress: 100,
      message: `Cirus Obfuscator finished in ${elapsedMs.toFixed(1)} ms. Output size: ${outputBytes.toLocaleString()} bytes.`,
      elapsedMs,
      metrics: {
        inputBytes,
        outputBytes,
        tokenCount: tokens.length,
        statementCount: ast.body.length,
        constantPoolSize: constantCount,
        irInstructionCount,
        protoCount,
        payloadLength: lphPayload.length,
      },
    });

    return {
      code,
      elapsedMs,
      stats: {
        inputBytes,
        outputBytes,
        tokenCount: tokens.length,
        statementCount: ast.body.length,
        constantPoolSize: constantCount,
        irInstructionCount,
        protoCount,
        payloadLength: lphPayload.length,
        sha256Preview: checksum512.sha256Hex.slice(0, 16),
        checksum512Words: checksum512.words32,
      },
    };
  }
}
