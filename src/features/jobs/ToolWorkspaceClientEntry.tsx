'use client';

import React from 'react';
import {useSearchParams} from 'next/navigation';
import {type ToolConfig} from '@/config/tools';
import {ToolWorkspace} from '@/features/jobs/ToolWorkspace';

export function ToolWorkspaceClientEntry({tool}: {tool: ToolConfig}) {
  const searchParams = useSearchParams();
  const sourceJobOutputId = searchParams.get('sourceJobOutputId') || undefined;
  const fromTool = searchParams.get('from') || undefined;

  return (
    <ToolWorkspace
      key={`${tool.toolId}:${sourceJobOutputId || ''}`}
      tool={tool}
      initialSourceOutputId={sourceJobOutputId}
      initialFromTool={fromTool}
    />
  );
}
