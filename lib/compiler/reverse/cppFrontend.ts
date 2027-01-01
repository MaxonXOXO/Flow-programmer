import { errorDiagnostic } from '../diagnostics';
import type { CompilerDiagnostic } from '../diagnostics/types';
import type {
  ParsedCppUnit,
  ParsedDefine,
  ParsedExpr,
  ParsedFunction,
  ParsedGlobalDecl,
  ParsedInclude,
  ParsedStmt,
} from './types';

type TokenType =
  | 'KEYWORD'
  | 'IDENT'
  | 'NUMBER'
  | 'STRING'
  | 'CHAR'
  | 'OP'
  | 'PUNCT'
  | 'EOF';

interface Token {
  type: TokenType;
  value: string;
  line: number;
}

const CPP_KEYWORDS = new Set([
  'void',
  'int',
  'float',
  'double',
  'long',
  'short',
  'unsigned',
  'signed',
  'bool',
  'boolean',
  'char',
  'byte',
  'uint8_t',
  'uint16_t',
  'uint32_t',
  'int8_t',
  'int16_t',
  'int32_t',
  'size_t',
  'String',
  'const',
  'constexpr',
  'static',
  'if',
  'else',
  'for',
  'while',
  'return',
  'true',
  'false',
]);

const TYPE_KEYWORDS = new Set([
  'void',
  'int',
  'float',
  'double',
  'long',
  'short',
  'unsigned',
  'signed',
  'bool',
  'boolean',
  'char',
  'byte',
  'uint8_t',
  'uint16_t',
  'uint32_t',
  'int8_t',
  'int16_t',
  'int32_t',
  'size_t',
  'String',
  'const',
  'constexpr',
  'static',
]);

const TWO_CHAR_OPS = new Set([
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '+=',
  '-=',
  '*=',
  '/=',
  '++',
  '--',
  '<<',
  '>>',
]);

const ONE_CHAR_OPS = new Set(['+', '-', '*', '/', '%', '=', '<', '>', '!', '&', '|']);
const PUNCT_CHARS = new Set(['(', ')', '{', '}', '[', ']', ';', ',', '.', ':']);

function lexCppSource(
  source: string
): {
  tokens: Token[];
  includes: ParsedInclude[];
  defines: ParsedDefine[];
} {
  const tokens: Token[] = [];
  const includes: ParsedInclude[] = [];
  const defines: ParsedDefine[] = [];
  let i = 0;
  let line = 1;
  const len = source.length;

  while (i < len) {
    const ch = source[i];

    // Newline
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }

    // Other whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }

    // Single-line comment
    if (ch === '/' && source[i + 1] === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i++;
      continue;
    }

    // Multi-line comment
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < len - 1 && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }

    // Preprocessor directive (#include, #define)
    if (ch === '#') {
      const startLine = line;
      let rawDirective = '';
      i++;
      while (i < len && source[i] !== '\n') {
        rawDirective += source[i];
        i++;
      }
      const trimmed = rawDirective.trim();
      const incMatch = trimmed.match(/^include\s*([<"])([^>"]+)[>"]/);
      if (incMatch) {
        includes.push({
          header: incMatch[2].trim(),
          isSystem: incMatch[1] === '<',
          line: startLine,
        });
        continue;
      }
      // Ignore function-like macros such as `#define ADD(a, b) ((a) + (b))`
      if (/^define\s+[a-zA-Z_][a-zA-Z0-9_]*\(/.test(trimmed)) {
        continue;
      }
      const defMatch = trimmed.match(/^define\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+(.*)$/);
      if (defMatch) {
        const cleanedValue = stripDirectiveComments(defMatch[2]).trim();
        if (cleanedValue) {
          defines.push({
            name: defMatch[1],
            value: cleanedValue,
            line: startLine,
          });
        }
      }
      continue;
    }

    // String literal
    if (ch === '"') {
      const startLine = line;
      i++;
      let val = '';
      while (i < len && source[i] !== '"') {
        if (source[i] === '\\' && i + 1 < len) {
          const next = source[i + 1];
          if (next === 'n') val += '\n';
          else if (next === 't') val += '\t';
          else if (next === 'r') val += '\r';
          else val += next;
          i += 2;
          continue;
        }
        if (source[i] === '\n') line++;
        val += source[i];
        i++;
      }
      if (i < len) i++; // closing quote
      tokens.push({ type: 'STRING', value: val, line: startLine });
      continue;
    }

    // Char literal
    if (ch === "'") {
      const startLine = line;
      i++;
      let val = '';
      while (i < len && source[i] !== "'") {
        if (source[i] === '\\' && i + 1 < len) {
          val += source[i + 1];
          i += 2;
          continue;
        }
        val += source[i];
        i++;
      }
      if (i < len) i++;
      tokens.push({ type: 'CHAR', value: val, line: startLine });
      continue;
    }

    // Number (hex or decimal/float)
    if (/[0-9]/.test(ch)) {
      const startLine = line;
      let num = '';
      if (ch === '0' && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
        num = source.slice(i, i + 2);
        i += 2;
        while (i < len && /[0-9a-fA-F]/.test(source[i])) {
          num += source[i];
          i++;
        }
      } else {
        while (i < len && /[0-9.]/.test(source[i])) {
          num += source[i];
          i++;
        }
        // Optional C++ numeric suffix (UL, L, f, u)
        while (i < len && /[uUlLfF]/.test(source[i])) {
          i++;
        }
      }
      tokens.push({ type: 'NUMBER', value: num, line: startLine });
      continue;
    }

    // Identifier / Keyword
    if (/[a-zA-Z_]/.test(ch)) {
      const startLine = line;
      let id = '';
      while (i < len && /[a-zA-Z0-9_]/.test(source[i])) {
        id += source[i];
        i++;
      }
      tokens.push({
        type: CPP_KEYWORDS.has(id) ? 'KEYWORD' : 'IDENT',
        value: id,
        line: startLine,
      });
      continue;
    }

    // Two-character operator
    const two = source.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ type: 'OP', value: two, line });
      i += 2;
      continue;
    }

    // Single-character operator
    if (ONE_CHAR_OPS.has(ch)) {
      tokens.push({ type: 'OP', value: ch, line });
      i++;
      continue;
    }

    // Punctuation
    if (PUNCT_CHARS.has(ch)) {
      tokens.push({ type: 'PUNCT', value: ch, line });
      i++;
      continue;
    }

    // Skip unknown stray character
    i++;
  }

  tokens.push({ type: 'EOF', value: '', line });
  return { tokens, includes, defines };
}

function parseNumericToken(raw: string): { value: number; valueType: 'int' | 'float' } {
  if (/^0x/i.test(raw)) {
    return { value: parseInt(raw, 16), valueType: 'int' };
  }
  if (raw.includes('.')) {
    return { value: parseFloat(raw), valueType: 'float' };
  }
  return { value: parseInt(raw, 10), valueType: 'int' };
}

function stripDirectiveComments(raw: string): string {
  let out = '';
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inSingle) {
      out += ch;
      if (ch === '\\' && next !== undefined) {
        out += next;
        i++;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      out += ch;
      if (ch === '\\' && next !== undefined) {
        out += next;
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      out += ch;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      break;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < raw.length - 1 && !(raw[i] === '*' && raw[i + 1] === '/')) {
        i++;
      }
      if (i < raw.length - 1) i++; // skip '/'
      out += ' ';
      continue;
    }
    out += ch;
  }
  return out;
}

function stripOuterParens(raw: string): string {
  let s = raw.trim();
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    let wrapsWhole = true;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') depth--;
      if (depth === 0 && i < s.length - 1) {
        wrapsWhole = false;
        break;
      }
    }
    if (!wrapsWhole || depth !== 0) break;
    s = s.slice(1, -1).trim();
  }
  return s;
}

function parseMacroValue(raw: string, line: number): ParsedExpr {
  const trimmed = stripOuterParens(raw);
  if (/^0x[0-9a-fA-F]+$/i.test(trimmed)) {
    return { kind: 'Literal', value: parseInt(trimmed, 16), valueType: 'int', raw: trimmed, line };
  }
  if (/^-?\d+\.\d+$/.test(trimmed)) {
    return { kind: 'Literal', value: parseFloat(trimmed), valueType: 'float', raw: trimmed, line };
  }
  if (/^-?\d+$/.test(trimmed)) {
    return { kind: 'Literal', value: parseInt(trimmed, 10), valueType: 'int', raw: trimmed, line };
  }
  if (trimmed === 'true' || trimmed === 'false') {
    return { kind: 'Literal', value: trimmed === 'true', valueType: 'boolean', raw: trimmed, line };
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return { kind: 'Literal', value: trimmed.slice(1, -1), valueType: 'string', raw: trimmed, line };
  }
  return { kind: 'Identifier', name: trimmed, line };
}

function substituteMacrosInExpr(
  expr: ParsedExpr,
  defines: Map<string, string>,
  visited: Set<string> = new Set()
): ParsedExpr {
  switch (expr.kind) {
    case 'Identifier': {
      let cur = expr.name;
      const seen = new Set(visited);
      let resolved: string | undefined;
      let steps = 0;
      while (steps < 16) {
        const mapped = defines.get(cur);
        if (mapped === undefined || seen.has(cur)) break;
        seen.add(cur);
        resolved = mapped;
        const stripped = stripOuterParens(mapped);
        if (stripped === cur || !defines.has(stripped)) {
          resolved = stripped;
          break;
        }
        cur = stripped;
        steps++;
      }
      if (resolved !== undefined && resolved !== expr.name) {
        return parseMacroValue(resolved, expr.line);
      }
      return expr;
    }
    case 'MemberAccess':
      return {
        ...expr,
        object: substituteMacrosInExpr(expr.object, defines, visited),
      };
    case 'Binary':
      return {
        ...expr,
        left: substituteMacrosInExpr(expr.left, defines, visited),
        right: substituteMacrosInExpr(expr.right, defines, visited),
      };
    case 'Unary':
      return {
        ...expr,
        operand: substituteMacrosInExpr(expr.operand, defines, visited),
      };
    case 'Call':
      return {
        ...expr,
        args: expr.args.map((a) => substituteMacrosInExpr(a, defines, visited)),
      };
    case 'MethodCall':
      return {
        ...expr,
        object: substituteMacrosInExpr(expr.object, defines, visited),
        args: expr.args.map((a) => substituteMacrosInExpr(a, defines, visited)),
      };
    default:
      return expr;
  }
}

function substituteMacrosInStmt(stmt: ParsedStmt, defines: Map<string, string>): ParsedStmt {
  switch (stmt.kind) {
    case 'VarDecl':
      return {
        ...stmt,
        ...(stmt.init ? { init: substituteMacrosInExpr(stmt.init, defines) } : {}),
        ...(stmt.constructorArgs
          ? { constructorArgs: stmt.constructorArgs.map((a) => substituteMacrosInExpr(a, defines)) }
          : {}),
      };
    case 'Assign':
      return {
        ...stmt,
        value: substituteMacrosInExpr(stmt.value, defines),
      };
    case 'If':
      return {
        ...stmt,
        condition: substituteMacrosInExpr(stmt.condition, defines),
        thenBody: stmt.thenBody.map((s) => substituteMacrosInStmt(s, defines)),
        ...(stmt.elseBody ? { elseBody: stmt.elseBody.map((s) => substituteMacrosInStmt(s, defines)) } : {}),
      };
    case 'For':
      return {
        ...stmt,
        ...(stmt.init ? { init: substituteMacrosInStmt(stmt.init, defines) } : {}),
        ...(stmt.condition ? { condition: substituteMacrosInExpr(stmt.condition, defines) } : {}),
        ...(stmt.update
          ? {
              update:
                stmt.update.kind === 'Assign' || stmt.update.kind === 'VarDecl' || stmt.update.kind === 'ExprStmt'
                  ? substituteMacrosInStmt(stmt.update as ParsedStmt, defines)
                  : substituteMacrosInExpr(stmt.update as ParsedExpr, defines),
            }
          : {}),
        body: stmt.body.map((s) => substituteMacrosInStmt(s, defines)),
      };
    case 'While':
      return {
        ...stmt,
        condition: substituteMacrosInExpr(stmt.condition, defines),
        body: stmt.body.map((s) => substituteMacrosInStmt(s, defines)),
      };
    case 'Return':
      return {
        ...stmt,
        ...(stmt.value ? { value: substituteMacrosInExpr(stmt.value, defines) } : {}),
      };
    case 'ExprStmt':
      return {
        ...stmt,
        expr: substituteMacrosInExpr(stmt.expr, defines),
      };
  }
}

class CppRecursiveParser {
  private pos = 0;
  public diagnostics: CompilerDiagnostic[] = [];

  constructor(private readonly tokens: Token[]) {}

  private peek(offset = 0): Token {
    const idx = this.pos + offset;
    if (idx >= this.tokens.length) return this.tokens[this.tokens.length - 1];
    return this.tokens[idx];
  }

  private advance(): Token {
    const t = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return t;
  }

  private match(type: TokenType, value?: string): boolean {
    const t = this.peek();
    if (t.type !== type) return false;
    if (value !== undefined && t.value !== value) return false;
    this.advance();
    return true;
  }

  private expect(type: TokenType, value?: string): Token {
    const t = this.peek();
    if (t.type !== type || (value !== undefined && t.value !== value)) {
      const expected = value !== undefined ? `'${value}'` : type;
      throw new ParseError(`Expected ${expected}, got '${t.value || t.type}' at line ${t.line}`, t.line);
    }
    return this.advance();
  }

  private isTypeStart(offset = 0): boolean {
    const t = this.peek(offset);
    return t.type === 'KEYWORD' && TYPE_KEYWORDS.has(t.value);
  }

  private readTypeName(): { typeName: string; isReference: boolean; isConst: boolean } {
    const parts: string[] = [];
    let isConst = false;
    while (this.peek().type === 'KEYWORD' && TYPE_KEYWORDS.has(this.peek().value)) {
      const tok = this.advance();
      if (tok.value === 'const' || tok.value === 'constexpr') {
        isConst = true;
      } else if (tok.value !== 'static') {
        parts.push(tok.value);
      }
    }
    if (parts.length === 0 && this.peek().type === 'IDENT') {
      parts.push(this.advance().value);
    }
    let isReference = false;
    if (this.match('OP', '&')) {
      isReference = true;
    }
    if (this.match('OP', '*')) {
      parts.push('*');
    }
    return { typeName: parts.join(' '), isReference, isConst };
  }

  private parseTopLevelEnum(globals: ParsedGlobalDecl[]): void {
    this.expect('IDENT', 'enum');
    // Optional enum tag name (e.g. `enum Pins { ... }`)
    if (this.peek().type === 'IDENT') {
      this.advance();
    }
    this.expect('PUNCT', '{');
    let nextValue: number | undefined = 0;
    while (this.peek().type !== 'EOF' && !(this.peek().type === 'PUNCT' && this.peek().value === '}')) {
      const nameTok = this.expect('IDENT');
      let initializer: ParsedExpr;
      if (this.match('OP', '=')) {
        const valExpr = this.parseExpression();
        initializer = valExpr;
        if (valExpr.kind === 'Literal' && valExpr.valueType === 'int' && typeof valExpr.value === 'number') {
          nextValue = valExpr.value + 1;
        } else if (
          valExpr.kind === 'Unary' &&
          valExpr.op === '-' &&
          valExpr.operand.kind === 'Literal' &&
          valExpr.operand.valueType === 'int' &&
          typeof valExpr.operand.value === 'number'
        ) {
          nextValue = -valExpr.operand.value + 1;
        } else {
          nextValue = undefined;
        }
      } else {
        const autoVal = nextValue ?? 0;
        initializer = {
          kind: 'Literal',
          value: autoVal,
          valueType: 'int',
          raw: String(autoVal),
          line: nameTok.line,
        };
        nextValue = autoVal + 1;
      }
      globals.push({
        typeName: 'const int',
        name: nameTok.value,
        isConst: true,
        initializer,
        line: nameTok.line,
      });
      if (!this.match('PUNCT', ',')) break;
    }
    this.expect('PUNCT', '}');
    this.match('PUNCT', ';');
  }

  private parseGlobalDeclaratorTail(
    globals: ParsedGlobalDecl[],
    typeName: string,
    isReference: boolean,
    isConst: boolean,
    nameTok: Token,
    line: number
  ): void {
    // Global object constructor: Type name(arg1, arg2)
    if (this.match('PUNCT', '(')) {
      const constructorArgs = this.parseArgList();
      this.expect('PUNCT', ')');
      globals.push({
        typeName,
        name: nameTok.value,
        isReference,
        isConst,
        constructorArgs,
        line,
      });
      return;
    }
    // Global initialized declaration: Type name = expr
    if (this.match('OP', '=')) {
      const initializer = this.parseExpression();
      globals.push({
        typeName,
        name: nameTok.value,
        isReference,
        isConst,
        initializer,
        line,
      });
      return;
    }
    // Default-constructed global: Servo servo1
    globals.push({
      typeName,
      name: nameTok.value,
      isReference,
      isConst,
      line,
    });
  }

  public parseTopLevel(): { globals: ParsedGlobalDecl[]; functions: ParsedFunction[] } {
    const globals: ParsedGlobalDecl[] = [];
    const functions: ParsedFunction[] = [];

    while (this.peek().type !== 'EOF') {
      try {
        // Simple top-level enum declaration: enum [Name] { A = 1, B, C = 5 };
        if (this.peek().type === 'IDENT' && this.peek().value === 'enum') {
          this.parseTopLevelEnum(globals);
          continue;
        }

        if (this.isTypeStart() || (this.peek().type === 'IDENT' && (this.peek(1).type === 'IDENT' || (this.peek(1).type === 'OP' && (this.peek(1).value === '&' || this.peek(1).value === '*'))))) {
          const line = this.peek().line;
          const { typeName, isReference, isConst } = this.readTypeName();
          const nameTok = this.expect('IDENT');

          // Function definition
          if (this.match('PUNCT', '(')) {
            if (this.looksLikeFunctionParams()) {
              const params = this.parseParamList();
              this.expect('PUNCT', ')');
              if (this.match('PUNCT', ';')) {
                // Forward declaration — ignore
                continue;
              }
              const body = this.parseBlock();
              functions.push({
                name: nameTok.value,
                returnType: typeName,
                params,
                body,
                line,
              });
              continue;
            } else {
              // Global object constructor: Type name(arg1, arg2);
              const constructorArgs = this.parseArgList();
              this.expect('PUNCT', ')');
              globals.push({
                typeName,
                name: nameTok.value,
                isReference,
                isConst,
                constructorArgs,
                line,
              });
              while (this.match('PUNCT', ',')) {
                const nextName = this.expect('IDENT');
                this.parseGlobalDeclaratorTail(globals, typeName, isReference, isConst, nextName, nextName.line);
              }
              this.match('PUNCT', ';');
              continue;
            }
          }

          // Global initialized declaration: Type name = expr[, name2 = expr2...];
          if (this.match('OP', '=')) {
            const initializer = this.parseExpression();
            globals.push({
              typeName,
              name: nameTok.value,
              isReference,
              isConst,
              initializer,
              line,
            });
            while (this.match('PUNCT', ',')) {
              const nextName = this.expect('IDENT');
              this.parseGlobalDeclaratorTail(globals, typeName, isReference, isConst, nextName, nextName.line);
            }
            this.match('PUNCT', ';');
            continue;
          }

          // Default-constructed global: Servo servo1[, servo2];
          globals.push({
            typeName,
            name: nameTok.value,
            isReference,
            isConst,
            line,
          });
          while (this.match('PUNCT', ',')) {
            const nextName = this.expect('IDENT');
            this.parseGlobalDeclaratorTail(globals, typeName, isReference, isConst, nextName, nextName.line);
          }
          this.match('PUNCT', ';');
        } else {
          // Skip unexpected top-level token safely
          const bad = this.advance();
          this.diagnostics.push(
            errorDiagnostic(
              'reverse',
              'REVERSE_PARSE_ERROR',
              `Unexpected top-level token '${bad.value}' at line ${bad.line}.`
            )
          );
        }
      } catch (err) {
        const line = err instanceof ParseError ? err.line : this.peek().line;
        this.diagnostics.push(
          errorDiagnostic(
            'reverse',
            'REVERSE_PARSE_ERROR',
            err instanceof Error ? err.message : String(err),
            undefined,
            `Check syntax near line ${line}.`
          )
        );
        // Synchronize to next semicolon or closing brace
        while (this.peek().type !== 'EOF') {
          const t = this.advance();
          if (t.type === 'PUNCT' && (t.value === ';' || t.value === '}')) break;
        }
      }
    }

    return { globals, functions };
  }

  private looksLikeFunctionParams(): boolean {
    if (this.peek().type === 'PUNCT' && this.peek().value === ')') {
      // Check token after ')' — '{' or ';' after empty parens indicates function
      const after = this.peek(1);
      if (after.type === 'PUNCT' && after.value === '{') return true;
      return false;
    }
    // If first token inside '(' is a C++ type keyword followed by an ident, it's a function parameter list
    if (this.isTypeStart(0) && (this.peek(1).type === 'IDENT' || (this.peek(1).type === 'OP' && (this.peek(1).value === '&' || this.peek(1).value === '*')))) {
      return true;
    }
    // Or if after matching ')' comes '{'
    let depth = 1;
    let offset = 0;
    while (this.peek(offset).type !== 'EOF' && depth > 0) {
      const t = this.peek(offset);
      if (t.type === 'PUNCT' && t.value === '(') depth++;
      else if (t.type === 'PUNCT' && t.value === ')') depth--;
      offset++;
    }
    const nextAfterClose = this.peek(offset);
    return nextAfterClose.type === 'PUNCT' && nextAfterClose.value === '{';
  }

  private parseParamList(): Array<{ name: string; dataType: string }> {
    const params: Array<{ name: string; dataType: string }> = [];
    if (this.peek().type === 'PUNCT' && this.peek().value === ')') return params;
    do {
      if (this.peek().type === 'PUNCT' && this.peek().value === ')') break;
      const { typeName } = this.readTypeName();
      const nameTok = this.peek().type === 'IDENT' ? this.advance() : { value: `arg${params.length}` };
      params.push({ name: nameTok.value, dataType: typeName || 'int' });
    } while (this.match('PUNCT', ','));
    return params;
  }

  private parseArgList(): ParsedExpr[] {
    const args: ParsedExpr[] = [];
    if (this.peek().type === 'PUNCT' && this.peek().value === ')') return args;
    do {
      if (this.peek().type === 'PUNCT' && this.peek().value === ')') break;
      args.push(this.parseExpression());
    } while (this.match('PUNCT', ','));
    return args;
  }

  private parseBlock(): ParsedStmt[] {
    this.expect('PUNCT', '{');
    const stmts: ParsedStmt[] = [];
    while (this.peek().type !== 'EOF' && !(this.peek().type === 'PUNCT' && this.peek().value === '}')) {
      const t = this.peek();
      if (this.isTypeStart() || (t.type === 'IDENT' && this.peek(1).type === 'IDENT')) {
        stmts.push(...this.parseVarDeclStatementList());
        continue;
      }
      const stmt = this.parseStatement();
      if (stmt) stmts.push(stmt);
    }
    this.expect('PUNCT', '}');
    return stmts;
  }

  private parseVarDeclStatementList(): ParsedStmt[] {
    const line = this.peek().line;
    const { typeName, isConst } = this.readTypeName();
    const decls: ParsedStmt[] = [];
    do {
      const nameTok = this.expect('IDENT');
      if (this.match('OP', '=')) {
        const init = this.parseExpression();
        decls.push({ kind: 'VarDecl', typeName, name: nameTok.value, isConst, init, line });
      } else if (this.match('PUNCT', '(')) {
        const constructorArgs = this.parseArgList();
        this.expect('PUNCT', ')');
        decls.push({ kind: 'VarDecl', typeName, name: nameTok.value, isConst, constructorArgs, line });
      } else {
        decls.push({ kind: 'VarDecl', typeName, name: nameTok.value, isConst, line });
      }
    } while (this.match('PUNCT', ','));
    this.match('PUNCT', ';');
    return decls;
  }

  private parseStatement(): ParsedStmt | null {
    const t = this.peek();
    if (t.type === 'PUNCT' && t.value === ';') {
      this.advance();
      return null;
    }

    if (t.type === 'KEYWORD' && t.value === 'if') {
      return this.parseIf();
    }
    if (t.type === 'KEYWORD' && t.value === 'for') {
      return this.parseFor();
    }
    if (t.type === 'KEYWORD' && t.value === 'while') {
      return this.parseWhile();
    }
    if (t.type === 'KEYWORD' && t.value === 'return') {
      const line = this.advance().line;
      if (this.match('PUNCT', ';')) {
        return { kind: 'Return', line };
      }
      const value = this.parseExpression();
      this.match('PUNCT', ';');
      return { kind: 'Return', value, line };
    }

    // Variable declaration (starts with type keyword, or Ident Ident)
    if (
      this.isTypeStart() ||
      (t.type === 'IDENT' && this.peek(1).type === 'IDENT')
    ) {
      const line = t.line;
      const { typeName, isConst } = this.readTypeName();
      const nameTok = this.expect('IDENT');
      if (this.match('OP', '=')) {
        const init = this.parseExpression();
        this.match('PUNCT', ';');
        return { kind: 'VarDecl', typeName, name: nameTok.value, isConst, init, line };
      }
      if (this.match('PUNCT', '(')) {
        const constructorArgs = this.parseArgList();
        this.expect('PUNCT', ')');
        this.match('PUNCT', ';');
        return { kind: 'VarDecl', typeName, name: nameTok.value, isConst, constructorArgs, line };
      }
      this.match('PUNCT', ';');
      return { kind: 'VarDecl', typeName, name: nameTok.value, isConst, line };
    }

    // Assignment or expression statement
    if (t.type === 'IDENT') {
      const next = this.peek(1);
      if (next.type === 'OP' && (next.value === '=' || next.value === '+=' || next.value === '-=' || next.value === '*=' || next.value === '/=')) {
        const nameTok = this.advance();
        const opTok = this.advance();
        const value = this.parseExpression();
        this.match('PUNCT', ';');
        return { kind: 'Assign', target: nameTok.value, op: opTok.value, value, line: nameTok.line };
      }
      if (next.type === 'OP' && (next.value === '++' || next.value === '--')) {
        const nameTok = this.advance();
        const opTok = this.advance();
        this.match('PUNCT', ';');
        return {
          kind: 'Assign',
          target: nameTok.value,
          op: '=',
          value: {
            kind: 'Binary',
            op: opTok.value === '++' ? '+' : '-',
            left: { kind: 'Identifier', name: nameTok.value, line: nameTok.line },
            right: { kind: 'Literal', value: 1, valueType: 'int', line: nameTok.line },
            line: nameTok.line,
          },
          line: nameTok.line,
        };
      }
    }

    const line = t.line;
    const expr = this.parseExpression();
    this.match('PUNCT', ';');
    return { kind: 'ExprStmt', expr, line };
  }

  private parseIf(): ParsedStmt {
    const line = this.expect('KEYWORD', 'if').line;
    this.expect('PUNCT', '(');
    const condition = this.parseExpression();
    this.expect('PUNCT', ')');
    const thenBody =
      this.peek().type === 'PUNCT' && this.peek().value === '{'
        ? this.parseBlock()
        : (() => {
            const s = this.parseStatement();
            return s ? [s] : [];
          })();
    let elseBody: ParsedStmt[] | undefined;
    if (this.match('KEYWORD', 'else')) {
      if (this.peek().type === 'KEYWORD' && this.peek().value === 'if') {
        elseBody = [this.parseIf()];
      } else if (this.peek().type === 'PUNCT' && this.peek().value === '{') {
        elseBody = this.parseBlock();
      } else {
        const s = this.parseStatement();
        elseBody = s ? [s] : [];
      }
    }
    return { kind: 'If', condition, thenBody, ...(elseBody ? { elseBody } : {}), line };
  }

  private parseFor(): ParsedStmt {
    const line = this.expect('KEYWORD', 'for').line;
    this.expect('PUNCT', '(');
    let init: ParsedStmt | undefined;
    if (!this.match('PUNCT', ';')) {
      init = this.parseStatement() ?? undefined;
    }
    let condition: ParsedExpr | undefined;
    if (!this.match('PUNCT', ';')) {
      condition = this.parseExpression();
      this.expect('PUNCT', ';');
    }
    let update: ParsedStmt | ParsedExpr | undefined;
    if (!(this.peek().type === 'PUNCT' && this.peek().value === ')')) {
      const t = this.peek();
      const next = this.peek(1);
      if (t.type === 'IDENT' && next.type === 'OP' && (next.value === '=' || next.value === '+=' || next.value === '-=')) {
        const nameTok = this.advance();
        const opTok = this.advance();
        const val = this.parseExpression();
        update = { kind: 'Assign', target: nameTok.value, op: opTok.value, value: val, line: nameTok.line };
      } else if (t.type === 'IDENT' && next.type === 'OP' && (next.value === '++' || next.value === '--')) {
        const nameTok = this.advance();
        const opTok = this.advance();
        update = {
          kind: 'Assign',
          target: nameTok.value,
          op: '=',
          value: {
            kind: 'Binary',
            op: opTok.value === '++' ? '+' : '-',
            left: { kind: 'Identifier', name: nameTok.value, line: nameTok.line },
            right: { kind: 'Literal', value: 1, valueType: 'int', line: nameTok.line },
            line: nameTok.line,
          },
          line: nameTok.line,
        };
      } else {
        update = this.parseExpression();
      }
    }
    this.expect('PUNCT', ')');
    const body =
      this.peek().type === 'PUNCT' && this.peek().value === '{'
        ? this.parseBlock()
        : (() => {
            const s = this.parseStatement();
            return s ? [s] : [];
          })();
    return {
      kind: 'For',
      ...(init ? { init } : {}),
      ...(condition ? { condition } : {}),
      ...(update ? { update } : {}),
      body,
      line,
    };
  }

  private parseWhile(): ParsedStmt {
    const line = this.expect('KEYWORD', 'while').line;
    this.expect('PUNCT', '(');
    const condition = this.parseExpression();
    this.expect('PUNCT', ')');
    const body =
      this.peek().type === 'PUNCT' && this.peek().value === '{'
        ? this.parseBlock()
        : (() => {
            const s = this.parseStatement();
            return s ? [s] : [];
          })();
    return { kind: 'While', condition, body, line };
  }

  private parseExpression(): ParsedExpr {
    return this.parseLogicalOr();
  }

  private parseLogicalOr(): ParsedExpr {
    let left = this.parseLogicalAnd();
    while (this.match('OP', '||')) {
      const right = this.parseLogicalAnd();
      left = { kind: 'Binary', op: '||', left, right, line: left.line };
    }
    return left;
  }

  private parseLogicalAnd(): ParsedExpr {
    let left = this.parseEquality();
    while (this.match('OP', '&&')) {
      const right = this.parseEquality();
      left = { kind: 'Binary', op: '&&', left, right, line: left.line };
    }
    return left;
  }

  private parseEquality(): ParsedExpr {
    let left = this.parseComparison();
    while (this.peek().type === 'OP' && (this.peek().value === '==' || this.peek().value === '!=')) {
      const op = this.advance().value;
      const right = this.parseComparison();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseComparison(): ParsedExpr {
    let left = this.parseAdditive();
    while (
      this.peek().type === 'OP' &&
      (this.peek().value === '<' ||
        this.peek().value === '<=' ||
        this.peek().value === '>' ||
        this.peek().value === '>=')
    ) {
      const op = this.advance().value;
      const right = this.parseAdditive();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseAdditive(): ParsedExpr {
    let left = this.parseMultiplicative();
    while (this.peek().type === 'OP' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.advance().value;
      const right = this.parseMultiplicative();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseMultiplicative(): ParsedExpr {
    let left = this.parseUnary();
    while (
      this.peek().type === 'OP' &&
      (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%')
    ) {
      const op = this.advance().value;
      const right = this.parseUnary();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseUnary(): ParsedExpr {
    if (
      this.peek().type === 'OP' &&
      (this.peek().value === '!' || this.peek().value === '-' || this.peek().value === '&')
    ) {
      const opTok = this.advance();
      const operand = this.parseUnary();
      if (opTok.value === '-' && operand.kind === 'Literal' && typeof operand.value === 'number') {
        return { ...operand, value: -operand.value };
      }
      return { kind: 'Unary', op: opTok.value, operand, line: opTok.line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): ParsedExpr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match('PUNCT', '.')) {
        const memberTok = this.expect('IDENT');
        if (this.match('PUNCT', '(')) {
          const args = this.parseArgList();
          this.expect('PUNCT', ')');
          expr = { kind: 'MethodCall', object: expr, method: memberTok.value, args, line: expr.line };
        } else {
          expr = { kind: 'MemberAccess', object: expr, member: memberTok.value, line: expr.line };
        }
      } else if (this.match('PUNCT', '(') && expr.kind === 'Identifier') {
        const args = this.parseArgList();
        this.expect('PUNCT', ')');
        expr = { kind: 'Call', callee: expr.name, args, line: expr.line };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): ParsedExpr {
    const t = this.peek();

    if (this.match('PUNCT', '(')) {
      const expr = this.parseExpression();
      this.expect('PUNCT', ')');
      return expr;
    }

    if (t.type === 'NUMBER') {
      this.advance();
      const { value, valueType } = parseNumericToken(t.value);
      return { kind: 'Literal', value, valueType, raw: t.value, line: t.line };
    }

    if (t.type === 'STRING' || t.type === 'CHAR') {
      this.advance();
      return { kind: 'Literal', value: t.value, valueType: 'string', line: t.line };
    }

    if (t.type === 'KEYWORD' && (t.value === 'true' || t.value === 'false')) {
      this.advance();
      return { kind: 'Literal', value: t.value === 'true', valueType: 'boolean', line: t.line };
    }

    // Handle C++ casts like String(x) or float(x)
    if (t.type === 'KEYWORD' && TYPE_KEYWORDS.has(t.value) && this.peek(1).type === 'PUNCT' && this.peek(1).value === '(') {
      const kw = this.advance();
      this.advance(); // '('
      const args = this.parseArgList();
      this.expect('PUNCT', ')');
      return { kind: 'Call', callee: kw.value, args, line: kw.line };
    }

    if (t.type === 'IDENT') {
      this.advance();
      return { kind: 'Identifier', name: t.value, line: t.line };
    }

    throw new ParseError(`Unexpected token '${t.value || t.type}' in expression at line ${t.line}`, t.line);
  }
}

class ParseError extends Error {
  constructor(message: string, public readonly line: number) {
    super(message);
  }
}

/**
 * Parses Arduino / ESP32 / Pico SDK C++ source into a structured `ParsedCppUnit`,
 * preserving `#include`, `#define`, global declarations, `setup()`, `loop()`
 * (or Pico `int main()` with `while (true)`), and helper functions.
 */
export function parseCppSource(source: string): ParsedCppUnit {
  const { tokens, includes, defines } = lexCppSource(source);
  const parser = new CppRecursiveParser(tokens);
  const { globals, functions: allFunctions } = parser.parseTopLevel();

  const defineMap = new Map<string, string>();
  for (const def of defines) {
    defineMap.set(def.name, def.value);
  }

  let setup: ParsedStmt[] = [];
  let loop: ParsedStmt[] = [];
  const functions: ParsedFunction[] = [];

  for (const fn of allFunctions) {
    if (fn.name === 'setup' && fn.params.length === 0) {
      setup = fn.body;
    } else if (fn.name === 'loop' && fn.params.length === 0) {
      loop = fn.body;
    } else if (fn.name === 'main') {
      // Split Pico SDK `int main() { <setup>; while (true) { <loop>; } return 0; }`
      let foundWhile = false;
      for (const stmt of fn.body) {
        if (
          !foundWhile &&
          stmt.kind === 'While' &&
          stmt.condition.kind === 'Literal' &&
          (stmt.condition.value === true || stmt.condition.value === 1)
        ) {
          loop = stmt.body;
          foundWhile = true;
        } else if (!foundWhile) {
          setup.push(stmt);
        } else if (stmt.kind === 'Return') {
          continue;
        } else {
          loop.push(stmt);
        }
      }
    } else {
      functions.push(fn);
    }
  }

  // Macro substitution pass for globals, setup, loop, and user functions
  const substitutedGlobals = globals.map((g) => ({
    ...g,
    ...(g.constructorArgs
      ? { constructorArgs: g.constructorArgs.map((a) => substituteMacrosInExpr(a, defineMap)) }
      : {}),
    ...(g.initializer ? { initializer: substituteMacrosInExpr(g.initializer, defineMap) } : {}),
  }));

  return {
    includes,
    defines,
    globals: substitutedGlobals,
    setup: setup.map((s) => substituteMacrosInStmt(s, defineMap)),
    loop: loop.map((s) => substituteMacrosInStmt(s, defineMap)),
    functions: functions.map((fn) => ({
      ...fn,
      body: fn.body.map((s) => substituteMacrosInStmt(s, defineMap)),
    })),
    diagnostics: parser.diagnostics,
  };
}
