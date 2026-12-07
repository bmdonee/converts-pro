'use client';

import React, {useState} from 'react';
import {Bookmark, Layers, Plus, Trash2} from 'lucide-react';
import {getToolById, isToolEnabled, type ToolConfig} from '@/config/tools';
import {type ToolSettings, type WorkflowStepInput} from '@/contracts/api';
import {useAppContext} from '@/components/providers/AppContext';
import {ToolSettingsPanel} from '@/features/tool-settings/ToolSettingsPanel';

interface RecipeBuilderProps {
  primaryTool: ToolConfig;
  primarySettings: ToolSettings;
  extraSteps: WorkflowStepInput[];
  disabled?: boolean;
  onChangeExtraSteps: (next: WorkflowStepInput[]) => void;
}

export function RecipeBuilder({
  primaryTool,
  primarySettings,
  extraSteps,
  disabled = false,
  onChangeExtraSteps,
}: RecipeBuilderProps) {
  const {api, addToast} = useAppContext();
  const [open, setOpen] = useState(false);
  const [savingRecipe, setSavingRecipe] = useState(false);

  // Determine the last tool in the current chain so we only offer valid compatible next steps
  const lastToolId =
    extraSteps.length > 0 ? extraSteps[extraSteps.length - 1].toolId : primaryTool.toolId;
  const lastTool = getToolById(lastToolId);

  const compatibleNextTools = (lastTool?.chainableToolIds || [])
    .map((id) => getToolById(id))
    .filter((t): t is ToolConfig => Boolean(t && isToolEnabled(t) && !t.multiOutput));

  if (compatibleNextTools.length === 0 && extraSteps.length === 0) {
    return null;
  }

  const handleAddStep = (nextTool: ToolConfig) => {
    if (extraSteps.length >= 2) return; // Max 3 total steps (1 primary + 2 follow-on)
    onChangeExtraSteps([
      ...extraSteps,
      {
        toolId: nextTool.toolId,
        settings: {...nextTool.defaultSettings},
      },
    ]);
  };

  const handleUpdateStepSettings = (idx: number, nextStepSettings: ToolSettings) => {
    const updated = extraSteps.map((step, i) =>
      i === idx ? {...step, settings: nextStepSettings} : step,
    );
    onChangeExtraSteps(updated);
  };

  const handleRemoveStep = (idx: number) => {
    // Truncate from idx onward so chain compatibility stays valid
    onChangeExtraSteps(extraSteps.slice(0, idx));
  };

  const handleSaveRecipePreset = async () => {
    if (extraSteps.length === 0) return;
    setSavingRecipe(true);
    const allStepNames = [
      primaryTool.shortTitle,
      ...extraSteps.map((s) => getToolById(s.toolId)?.shortTitle || s.toolId),
    ];
    const recipeName = `Recipe: ${allStepNames.join(' → ')}`.slice(0, 60);

    try {
      if (api.mode === 'live') {
        await fetch('/api/v1/workspace/presets', {
          method: 'POST',
          credentials: 'include',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            name: recipeName,
            toolId: primaryTool.toolId,
            settings: {
              ...primarySettings,
              recipeSteps: extraSteps,
            },
          }),
        });
      }
      addToast({
        title: 'Multi-step recipe saved to presets',
        description: recipeName,
        tone: 'success',
      });
    } finally {
      setSavingRecipe(false);
    }
  };

  return (
    <div className="cut-sm border border-rule bg-paper-2 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <Layers className="h-4 w-4 text-accent-deep" aria-hidden="true" />
          <span className="font-semibold text-ink">Recipe Mode (Multi-Step Workflow):</span>
          {extraSteps.length > 0 ? (
            <span className="tag tag-accent font-semibold">
              {1 + extraSteps.length} steps active
            </span>
          ) : (
            <span className="text-ink-2">Chain 2–3 compatible tools in one automated run.</span>
          )}
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className="key key-sm key-quiet"
        >
          <span>
            {open
              ? 'Hide Recipe Builder'
              : extraSteps.length > 0
                ? 'Edit Recipe Steps'
                : '+ Build Multi-Step Recipe'}
          </span>
        </button>
      </div>

      {open || extraSteps.length > 0 ? (
        <div className="mt-3 space-y-4 border-t border-rule pt-3">
          {/* Ordered Step Chain Summary Pills */}
          <ol className="flex flex-wrap items-center gap-2 text-xs" aria-label="Recipe steps">
            <li className="inline-flex items-center gap-1.5 rounded-[4px] border border-accent-edge bg-accent-wash px-2.5 py-1.5 font-semibold text-ink">
              <span className="mono text-[11px] text-accent-deep">01.</span>
              <span>{primaryTool.shortTitle}</span>
            </li>

            {extraSteps.map((step, idx) => {
              const stepTool = getToolById(step.toolId);
              return (
                <React.Fragment key={`${step.toolId}-${idx}`}>
                  <span className="mono text-muted" aria-hidden="true">
                    →
                  </span>
                  <li className="inline-flex items-center gap-1.5 rounded-[4px] border border-rule-2 bg-paper px-2.5 py-1.5 font-medium text-ink">
                    <span className="mono text-[11px] text-accent-deep">0{idx + 2}.</span>
                    <span>{stepTool?.shortTitle || step.toolId}</span>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleRemoveStep(idx)}
                      aria-label={`Remove step ${stepTool?.title || step.toolId}`}
                      className="ms-1 text-muted hover:text-error"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                </React.Fragment>
              );
            })}
          </ol>

          {/* Per-Step Parameter Panels for Step 02 and Step 03 */}
          {extraSteps.length > 0 ? (
            <div className="space-y-3">
              {extraSteps.map((step, idx) => {
                const stepTool = getToolById(step.toolId);
                if (!stepTool) return null;

                return (
                  <div
                    key={`settings-${step.toolId}-${idx}`}
                    className="rounded-[6px] border border-rule-2 bg-paper p-3.5"
                  >
                    <div className="mb-2.5 flex items-center justify-between border-b border-rule pb-2">
                      <div className="flex items-center gap-2">
                        <span className="tag tag-accent mono font-semibold">
                          Step 0{idx + 2} Parameters
                        </span>
                        <h4 className="text-xs font-bold text-ink">{stepTool.title}</h4>
                      </div>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleRemoveStep(idx)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-muted hover:text-error"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Remove step</span>
                      </button>
                    </div>

                    <ToolSettingsPanel
                      tool={stepTool}
                      settings={step.settings || stepTool.defaultSettings}
                      disabled={disabled}
                      onChange={(nextSettings) => handleUpdateStepSettings(idx, nextSettings)}
                    />
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* Add Next Compatible Step Pills (up to 3 total steps) */}
          {extraSteps.length < 2 && compatibleNextTools.length > 0 ? (
            <div>
              <p className="label mb-1.5">
                Add Step 0{extraSteps.length + 2} (compatible with {lastTool?.outputLabel || 'output'}):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {compatibleNextTools.map((nextTool) => (
                  <button
                    key={nextTool.toolId}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleAddStep(nextTool)}
                    className="key key-sm key-quiet"
                  >
                    <Plus className="h-3 w-3 text-accent-deep" aria-hidden="true" />
                    <span>{nextTool.shortTitle}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {extraSteps.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2.5 text-[11px] text-muted">
              <span>
                Steps execute sequentially on the worker; all intermediate files expire within 1 hour.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={disabled || savingRecipe}
                  onClick={handleSaveRecipePreset}
                  className="key key-sm key-ghost"
                >
                  <Bookmark className="h-3 w-3" aria-hidden="true" />
                  <span>{savingRecipe ? 'Saving…' : 'Save recipe preset'}</span>
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChangeExtraSteps([])}
                  className="key key-sm key-ghost text-error"
                >
                  Clear recipe
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}