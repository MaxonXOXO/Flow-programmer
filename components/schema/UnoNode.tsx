'use client'

import React from 'react'
import { NodeProps } from '@xyflow/react'
import BoardNode from './BoardNode'

/**
 * Backward-compatibility wrapper for legacy 'unoNode' schema nodes.
 * Delegates rendering to data-driven BoardNode without injecting silent board fallbacks.
 */
export default function UnoNode(props: NodeProps) {
  return <BoardNode {...props} />
}