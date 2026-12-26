import type { CompilerBackend, BackendDiagnostic } from './types';
import type {
  ProgramNode,
  StatementNode,
  ExpressionNode,
  ProgramStatementNode,
} from '../ast/ast';
import type { IRExpression, IRStatement, LoweredIRProgram } from '../ir/types';

/**
 * Validates whether the AST program uses operations supported by the backend capabilities.
 */
export function validateBackendCapabilities(
  program: ProgramNode,
  backend: CompilerBackend
): BackendDiagnostic[] {
  const diagnostics: BackendDiagnostic[] = [];
  const caps = backend.capabilities;

  function checkExpression(expr: ExpressionNode): void {
    if (!expr) return;
    if (expr.kind === 'CallExpression') {
      const callee = expr.callee.toLowerCase();
      if (callee === 'analogwrite' && caps.analogWrite === false) {
        diagnostics.push({
          severity: 'error',
          message: `Target '${backend.targetId}' does not support AST operation 'analogWrite'. Use target-specific PWM/DAC primitive instead.`,
        });
      } else if (callee === 'pulsein' && caps.pulseIn === false) {
        diagnostics.push({
          severity: 'error',
          message: `Target '${backend.targetId}' does not support AST operation 'pulseIn'.`,
        });
      } else if (callee === 'tone' && caps.tone === false) {
        diagnostics.push({
          severity: 'error',
          message: `Target '${backend.targetId}' does not support AST operation 'tone'.`,
        });
      }
      expr.arguments.forEach(checkExpression);
    } else if (expr.kind === 'BinaryExpression') {
      checkExpression(expr.left);
      checkExpression(expr.right);
    } else if (expr.kind === 'UnaryExpression') {
      checkExpression(expr.argument);
    }
  }

  function checkProgramStatement(stmt: ProgramStatementNode): void {
    if (!stmt) return;
    if (stmt.kind === 'FunctionDeclaration') {
      stmt.body.body.forEach(checkStatement);
      return;
    }
    checkStatement(stmt);
  }

  function checkStatement(stmt: StatementNode): void {
    if (!stmt) return;
    switch (stmt.kind) {
      case 'BlockStatement':
        stmt.body.forEach(checkStatement);
        break;
      case 'VariableDeclaration':
        checkExpression(stmt.value);
        break;
      case 'Assignment':
        checkExpression(stmt.value);
        break;
      case 'IfStatement':
        checkExpression(stmt.condition);
        stmt.consequent.body.forEach(checkStatement);
        if (stmt.alternate) stmt.alternate.body.forEach(checkStatement);
        break;
      case 'ForLoop':
        checkExpression(stmt.init.value);
        checkExpression(stmt.condition);
        if ('kind' in stmt.update && stmt.update.kind === 'Assignment') {
          checkExpression(stmt.update.value);
        } else {
          checkExpression(stmt.update as ExpressionNode);
        }
        stmt.body.body.forEach(checkStatement);
        break;
      case 'ReturnStatement':
        if (stmt.value) checkExpression(stmt.value);
        break;
      case 'ExpressionStatement':
        checkExpression(stmt.expression);
        break;
    }
  }

  program.body.forEach(checkProgramStatement);
  return diagnostics;
}

/**
 * Validates whether a lowered IR program uses unlowered operations forbidden by backend capabilities.
 */
export function validateLoweredIRCapabilities(
  loweredIr: LoweredIRProgram,
  backend: CompilerBackend
): BackendDiagnostic[] {
  const diagnostics: BackendDiagnostic[] = [];
  const caps = backend.capabilities;

  const checkExpr = (expr: IRExpression | undefined, nodeId?: string): void => {
    if (!expr) return;
    switch (expr.kind) {
      case 'PulseIn':
        if (caps.pulseIn === false) {
          diagnostics.push({
            severity: 'error',
            message: `Target '${backend.targetId}' does not support IR operation 'PulseIn'.`,
            ...(nodeId ? { nodeId } : {}),
          });
        }
        checkExpr(expr.state, nodeId);
        break;
      case 'Call': {
        const callee = expr.callee.toLowerCase();
        if (callee === 'analogwrite' && caps.analogWrite === false) {
          diagnostics.push({
            severity: 'error',
            message: `Target '${backend.targetId}' does not support unlowered 'analogWrite'.`,
            ...(nodeId ? { nodeId } : {}),
          });
        } else if (callee === 'pulsein' && caps.pulseIn === false) {
          diagnostics.push({
            severity: 'error',
            message: `Target '${backend.targetId}' does not support 'pulseIn'.`,
            ...(nodeId ? { nodeId } : {}),
          });
        } else if ((callee === 'tone' || callee === 'notone') && caps.tone === false) {
          diagnostics.push({
            severity: 'error',
            message: `Target '${backend.targetId}' does not support '${expr.callee}'.`,
            ...(nodeId ? { nodeId } : {}),
          });
        }
        expr.args.forEach((a) => checkExpr(a, nodeId));
        break;
      }
      case 'Binary':
        checkExpr(expr.left, nodeId);
        checkExpr(expr.right, nodeId);
        break;
      case 'Unary':
        checkExpr(expr.operand, nodeId);
        break;
      default:
        break;
    }
  };

  const checkStmt = (stmt: IRStatement): void => {
    switch (stmt.kind) {
      case 'VarDecl':
        checkExpr(stmt.init, stmt.nodeId);
        break;
      case 'Assign':
        checkExpr(stmt.value, stmt.nodeId);
        break;
      case 'DigitalWrite':
        checkExpr(stmt.value, stmt.nodeId);
        break;
      case 'AnalogWrite':
        if (caps.analogWrite === false) {
          diagnostics.push({
            severity: 'error',
            message: `Target '${backend.targetId}' does not support unlowered IR operation 'AnalogWrite'.`,
            ...(stmt.nodeId ? { nodeId: stmt.nodeId } : {}),
          });
        }
        checkExpr(stmt.value, stmt.nodeId);
        break;
      case 'Delay':
        checkExpr(stmt.duration, stmt.nodeId);
        break;
      case 'SerialPrint':
        stmt.args.forEach((a) => checkExpr(a, stmt.nodeId));
        break;
      case 'PeripheralOp': {
        const op = stmt.op.toLowerCase();
        if ((op === 'tone' || op === 'notone') && caps.tone === false) {
          diagnostics.push({
            severity: 'error',
            message: `Target '${backend.targetId}' does not support peripheral op '${stmt.op}'.`,
            ...(stmt.nodeId ? { nodeId: stmt.nodeId } : {}),
          });
        }
        stmt.args.forEach((a) => checkExpr(a, stmt.nodeId));
        break;
      }
      case 'If':
        checkExpr(stmt.condition, stmt.nodeId);
        stmt.thenBody.forEach(checkStmt);
        stmt.elseBody?.forEach(checkStmt);
        break;
      case 'For':
        checkStmt(stmt.init);
        checkExpr(stmt.condition, stmt.nodeId);
        if (
          'kind' in stmt.update &&
          (stmt.update.kind === 'Assign' ||
            stmt.update.kind === 'VarDecl' ||
            stmt.update.kind === 'Expr')
        ) {
          checkStmt(stmt.update);
        } else {
          checkExpr(stmt.update as IRExpression, stmt.nodeId);
        }
        stmt.body.forEach(checkStmt);
        break;
      case 'Return':
        if (stmt.value) checkExpr(stmt.value, stmt.nodeId);
        break;
      case 'Expr':
        checkExpr(stmt.expression, stmt.nodeId);
        break;
      default:
        break;
    }
  };

  (loweredIr.loweredSetup || []).forEach(checkStmt);
  (loweredIr.loweredLoop || []).forEach(checkStmt);
  (loweredIr.loweredFunctions || []).forEach((fn) => fn.body.forEach(checkStmt));

  return diagnostics;
}
