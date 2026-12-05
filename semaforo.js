/**
 * FocusLife - Módulo Semáforo Financeiro
 * Classificação automática baseada na porcentagem de utilização dos tetos:
 * - VERDE: abaixo de 50%
 * - AMARELO: 50% até menos de 70%
 * - LARANJA: 70% até menos de 82%
 * - VERMELHO: 82% ou mais
 */
(function (global) {
  'use strict';

  function classifyPercentage(pct) {
    if (pct < 50) {
      return { color: 'verde', label: 'VERDE' };
    }
    if (pct < 70) {
      return { color: 'amarelo', label: 'AMARELO' };
    }
    if (pct < 82) {
      return { color: 'laranja', label: 'LARANJA' };
    }
    return { color: 'vermelho', label: 'VERMELHO' };
  }

  function evaluateUsage(spentCents, limitCents, contextName, isOverall) {
    var spent = Number.isInteger(spentCents) && spentCents > 0 ? spentCents : 0;
    var limit = Number.isInteger(limitCents) && limitCents > 0 ? limitCents : 0;

    if (limit === 0) {
      if (spent === 0) {
        return {
          name: contextName,
          spentCents: 0,
          limitCents: 0,
          remainingCents: 0,
          percentage: 0,
          progressWidth: 0,
          color: 'verde',
          label: 'VERDE',
          hasLimit: false,
          exceeded: false,
          message: isOverall
            ? 'Nenhum teto mensal definido. Configure limites nas categorias para ativar o controle.'
            : 'Sem gastos e sem teto definido neste mês.'
        };
      }
      return {
        name: contextName,
        spentCents: spent,
        limitCents: 0,
        remainingCents: -spent,
        percentage: 100,
        progressWidth: 100,
        color: 'vermelho',
        label: 'VERMELHO',
        hasLimit: false,
        exceeded: true,
        message: isOverall
          ? 'Há despesas registradas sem teto configurado. Defina seus limites para evitar descontrole.'
          : 'Gastos registrados sem teto definido para esta categoria.'
      };
    }

    var rawPct = (spent / limit) * 100;
    var percentage = Math.round(rawPct * 10) / 10;
    var status = classifyPercentage(percentage);
    var remainingCents = limit - spent;
    var exceeded = spent >= limit && spent > 0;
    var progressWidth = Math.min(100, Math.max(0, percentage));

    var message = '';
    if (percentage < 50) {
      message = isOverall
        ? 'Orçamento geral confortável. Seus gastos estão bem abaixo da metade dos tetos.'
        : 'Uso saudável do teto de ' + contextName + '. Margem ampla até o limite.';
    } else if (percentage < 70) {
      message = isOverall
        ? 'Atenção moderada: o consumo geral passou de 50%. Acompanhe os gastos variáveis.'
        : 'Consumo moderado em ' + contextName + '. Mantenha o ritmo controlado.';
    } else if (percentage < 82) {
      message = isOverall
        ? 'Zona laranja (70%+): orçamento em alerta preventivo. O Tesouraço já sinalizou oportunidades de economia.'
        : 'Alerta em ' + contextName + ': acima de 70% do teto. Evite novos gastos não essenciais.';
    } else if (percentage < 100) {
      message = isOverall
        ? 'Zona vermelha (82%+): risco alto de estourar o orçamento mensal. Priorize contenção imediata.'
        : 'Crítico em ' + contextName + ': quase no limite (' + percentage.toFixed(1).replace('.', ',') + '%).';
    } else {
      message = isOverall
        ? 'Tetos mensais ultrapassados! Plano de contenção do Tesouraço ativado automaticamente.'
        : 'Teto de ' + contextName + ' atingido ou ultrapassado! Contenção recomendada pelo Tesouraço.';
    }

    return {
      name: contextName,
      spentCents: spent,
      limitCents: limit,
      remainingCents: remainingCents,
      percentage: percentage,
      progressWidth: progressWidth,
      color: status.color,
      label: status.label,
      hasLimit: true,
      exceeded: exceeded,
      message: message
    };
  }

  function evaluateCategoryCeiling(categoryName, spentCents, limitCents) {
    return evaluateUsage(spentCents, limitCents, categoryName, false);
  }

  function evaluateOverallBudget(state, monthKey, financeiro) {
    var fin = financeiro || global.FocusLife.Financeiro;
    var byCategory = fin.getExpensesByCategory(state, monthKey);
    var ceilings = (state && state.ceilings) ? state.ceilings : {};

    var totalSpentCents = 0;
    var totalLimitCents = 0;

    Object.keys(byCategory).forEach(function (cat) {
      totalSpentCents += byCategory[cat] || 0;
    });

    Object.keys(ceilings).forEach(function (cat) {
      if (Number.isInteger(ceilings[cat]) && ceilings[cat] > 0) {
        totalLimitCents += ceilings[cat];
      }
    });

    var overall = evaluateUsage(totalSpentCents, totalLimitCents, 'Orçamento Geral', true);

    var categories = fin.EXPENSE_CATEGORIES.map(function (catObj) {
      var catName = catObj.name;
      var spent = byCategory[catName] || 0;
      var limit = Number.isInteger(ceilings[catName]) ? ceilings[catName] : 0;
      var evaluation = evaluateCategoryCeiling(catName, spent, limit);
      evaluation.essentiality = catObj.essentiality;
      evaluation.essentialityLabel = catObj.label;
      return evaluation;
    });

    return {
      overall: overall,
      categories: categories,
      totalSpentCents: totalSpentCents,
      totalLimitCents: totalLimitCents
    };
  }

  var api = {
    classifyPercentage: classifyPercentage,
    evaluateCategoryCeiling: evaluateCategoryCeiling,
    evaluateOverallBudget: evaluateOverallBudget
  };

  global.FocusLife = global.FocusLife || {};
  global.FocusLife.Semaforo = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);