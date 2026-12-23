/**
 * FocusLife - Módulo de Metas (Projeto Foco — Fase 2)
 * Gerenciamento de múltiplas metas financeiras, progresso, validação e preparação do Modo Foco.
 */
(function (global) {
  'use strict';

  var PRIORITIES = ['low', 'normal', 'high'];
  var STATUSES = ['planned', 'active', 'paused', 'completed'];

  var PRIORITY_META = {
    low: { label: 'Baixa', badgeClass: 'badge-neutral' },
    normal: { label: 'Normal', badgeClass: 'badge-positive' },
    high: { label: 'Alta', badgeClass: 'badge-orange' }
  };

  var STATUS_META = {
    planned: { label: 'Planejada', badgeClass: 'badge-neutral' },
    active: { label: 'Ativa', badgeClass: 'badge-positive' },
    paused: { label: 'Pausada', badgeClass: 'badge-warning' },
    completed: { label: 'Concluída', badgeClass: 'badge-positive' }
  };

  function getFin(deps) {
    return (deps && deps.Financeiro) || (global.FocusLife && global.FocusLife.Financeiro);
  }

  function parseLocalDate(dateStr) {
    var parts = String(dateStr).split('-');
    if (parts.length !== 3) return null;
    return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  }

  function validateGoalInput(input, deps) {
    var Fin = getFin(deps);
    var errors = [];
    var data = input || {};

    var title = typeof data.title === 'string' ? data.title.trim() : '';
    if (title.length < 2 || title.length > 70) {
      errors.push('Informe o nome da meta (entre 2 e 70 caracteres).');
    }

    var description = typeof data.description === 'string' ? data.description.trim().slice(0, 240) : '';

    var targetAmountCents = typeof data.targetAmountCents === 'number'
      ? (Number.isInteger(data.targetAmountCents) && data.targetAmountCents > 0 ? data.targetAmountCents : null)
      : Fin.parseCurrencyToCents(data.targetAmountRaw, { allowZero: false, allowNegative: false });

    if (!targetAmountCents) {
      errors.push('Informe um valor alvo válido maior que zero (ex: 5000,00).');
    }

    var savedRaw = typeof data.savedAmountRaw === 'string' ? data.savedAmountRaw.trim() : data.savedAmountRaw;
    var savedAmountCents = null;
    if (typeof data.savedAmountCents === 'number') {
      savedAmountCents = Number.isInteger(data.savedAmountCents) && data.savedAmountCents >= 0 ? data.savedAmountCents : null;
    } else if (savedRaw === '' || savedRaw === undefined || savedRaw === null) {
      savedAmountCents = 0;
    } else {
      savedAmountCents = Fin.parseCurrencyToCents(savedRaw, { allowZero: true, allowNegative: false });
    }

    if (savedAmountCents === null) {
      errors.push('Informe um valor já economizado válido (maior ou igual a zero).');
    }

    var deadline = typeof data.deadline === 'string' ? data.deadline.trim() : '';
    var today = Fin.getTodayDateString();
    if (!Fin.isValidDateString(deadline)) {
      errors.push('Informe um prazo válido.');
    } else if (deadline < today) {
      errors.push('O prazo da meta não pode ser uma data que já passou.');
    }

    var priority = PRIORITIES.indexOf(data.priority) >= 0 ? data.priority : 'normal';
    var status = STATUSES.indexOf(data.status) >= 0 ? data.status : 'planned';

    if (errors.length > 0) {
      return { valid: false, errors: errors };
    }

    return {
      valid: true,
      data: {
        title: title,
        description: description,
        targetAmountCents: targetAmountCents,
        savedAmountCents: savedAmountCents,
        deadline: deadline,
        priority: priority,
        status: status
      }
    };
  }

  function calculateGoalProgress(goal, deps) {
    var Fin = getFin(deps);
    var targetCents = goal && Number.isInteger(goal.targetAmountCents) ? goal.targetAmountCents : 0;
    var savedCents = goal && Number.isInteger(goal.savedAmountCents) && goal.savedAmountCents >= 0 ? goal.savedAmountCents : 0;
    var remainingCents = Math.max(0, targetCents - savedCents);

    var rawPct = targetCents > 0 ? (savedCents / targetCents) * 100 : 0;
    var percentage = Math.min(100, Math.round(rawPct * 10) / 10);
    var progressWidth = Math.min(100, Math.max(0, percentage));

    var todayStr = Fin.getTodayDateString();
    var todayDate = parseLocalDate(todayStr);
    var deadlineDate = parseLocalDate(goal.deadline);
    var daysRemaining = 0;
    var isOverdue = false;

    if (todayDate && deadlineDate) {
      daysRemaining = Math.round((deadlineDate.getTime() - todayDate.getTime()) / 86400000);
      isOverdue = daysRemaining < 0;
    }

    var deadlineText = '';
    if (isOverdue) {
      deadlineText = 'Prazo vencido há ' + Math.abs(daysRemaining) + ' dia(s)';
    } else if (daysRemaining === 0) {
      deadlineText = 'Vence hoje';
    } else if (daysRemaining === 1) {
      deadlineText = 'Falta 1 dia';
    } else {
      deadlineText = 'Faltam ' + daysRemaining + ' dias';
    }

    var barColor = 'verde';
    if (goal.status === 'paused') {
      barColor = 'amarelo';
    } else if (isOverdue && remainingCents > 0) {
      barColor = 'vermelho';
    } else if (percentage < 25 && daysRemaining <= 30) {
      barColor = 'laranja';
    }

    return {
      targetCents: targetCents,
      savedCents: savedCents,
      remainingCents: remainingCents,
      percentage: percentage,
      progressWidth: progressWidth,
      daysRemaining: daysRemaining,
      isOverdue: isOverdue,
      deadlineFormatted: Fin.formatDateBR(goal.deadline),
      deadlineText: deadlineText,
      barColor: barColor
    };
  }

  function getGoalsOverview(state, deps) {
    var goals = (state && Array.isArray(state.goals)) ? state.goals : [];
    var totalTargetCents = 0;
    var totalSavedCents = 0;
    var activeCount = 0;
    var completedCount = 0;

    goals.forEach(function (goal) {
      totalTargetCents += goal.targetAmountCents || 0;
      totalSavedCents += goal.savedAmountCents || 0;
      if (goal.status === 'active') activeCount += 1;
      if (goal.status === 'completed' || (goal.savedAmountCents >= goal.targetAmountCents && goal.targetAmountCents > 0)) {
        completedCount += 1;
      }
    });

    var totalRemainingCents = Math.max(0, totalTargetCents - totalSavedCents);
    var overallPct = totalTargetCents > 0
      ? Math.min(100, Math.round((totalSavedCents / totalTargetCents) * 1000) / 10)
      : 0;

    var focus = (state && state.focus) || {};
    var activeFocusGoal = focus.activeGoalId
      ? goals.find(function (g) { return g.id === focus.activeGoalId; }) || null
      : null;

    return {
      totalCount: goals.length,
      activeCount: activeCount,
      completedCount: completedCount,
      totalTargetCents: totalTargetCents,
      totalSavedCents: totalSavedCents,
      totalRemainingCents: totalRemainingCents,
      overallPercentage: overallPct,
      activeFocusGoal: activeFocusGoal,
      focusPlanStatus: focus.planStatus || 'inactive',
      items: goals.map(function (goal) {
        return {
          goal: goal,
          progress: calculateGoalProgress(goal, deps),
          isFocusActive: Boolean(focus.activeGoalId && focus.activeGoalId === goal.id)
        };
      })
    };
  }

  function upsertGoal(state, validatedData, existingId, deps) {
    var Fin = getFin(deps);
    var now = new Date().toISOString();
    if (!Array.isArray(state.goals)) {
      state.goals = [];
    }

    if (existingId) {
      var idx = state.goals.findIndex(function (g) { return g.id === existingId; });
      if (idx !== -1) {
        var current = state.goals[idx];
        state.goals[idx] = {
          id: current.id,
          title: validatedData.title,
          description: validatedData.description,
          targetAmountCents: validatedData.targetAmountCents,
          savedAmountCents: validatedData.savedAmountCents,
          deadline: validatedData.deadline,
          priority: validatedData.priority,
          status: validatedData.status,
          createdAt: current.createdAt || now,
          updatedAt: now
        };
        return state.goals[idx];
      }
    }

    var created = {
      id: Fin.generateId('goal'),
      title: validatedData.title,
      description: validatedData.description,
      targetAmountCents: validatedData.targetAmountCents,
      savedAmountCents: validatedData.savedAmountCents,
      deadline: validatedData.deadline,
      priority: validatedData.priority,
      status: validatedData.status,
      createdAt: now,
      updatedAt: now
    };
    state.goals.push(created);
    return created;
  }

  function deleteGoal(state, goalId) {
    if (!Array.isArray(state.goals)) {
      state.goals = [];
    }
    state.goals = state.goals.filter(function (g) { return g.id !== goalId; });
    if (state.focus && state.focus.activeGoalId === goalId) {
      state.focus.activeGoalId = null;
      state.focus.planStatus = 'inactive';
    }
    return state;
  }

  function activateFocusMode(state, goalId) {
    if (!Array.isArray(state.goals)) return null;
    var target = state.goals.find(function (g) { return g.id === goalId; });
    if (!target) return null;

    state.focus = state.focus || {};
    state.focus.activeGoalId = target.id;
    state.focus.planStatus = 'draft';
    return target;
  }

  var api = {
    PRIORITIES: PRIORITIES,
    STATUSES: STATUSES,
    PRIORITY_META: PRIORITY_META,
    STATUS_META: STATUS_META,
    validateGoalInput: validateGoalInput,
    calculateGoalProgress: calculateGoalProgress,
    getGoalsOverview: getGoalsOverview,
    upsertGoal: upsertGoal,
    deleteGoal: deleteGoal,
    activateFocusMode: activateFocusMode
  };

  global.FocusLife = global.FocusLife || {};
  global.FocusLife.Metas = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
