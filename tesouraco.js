/**
 * FocusLife - Tesouraço (Inteligência Financeira baseada em Regras)
 * Analisa receitas, despesas, saldo, categorias, tetos e gastos recorrentes.
 * Atua automaticamente nos gatilhos (70%, 82%, >=100%) e preserva gastos essenciais.
 * Nunca executa bloqueios, cancelamentos ou movimentações automáticas sem aprovação.
 */
(function (global) {
  'use strict';

  function normalizeDesc(text) {
    return String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function detectRecurringExpenses(state, monthKey, financeiro) {
    var fin = financeiro || global.FocusLife.Financeiro;
    var allTxs = (state && Array.isArray(state.transactions)) ? state.transactions : [];
    var monthTxs = fin.getTransactionsForMonth(state, monthKey).filter(function (t) {
      return t.type === 'saida';
    });

    // Mapeia descrições que aparecem em mais de 1 mês distinto
    var descMonths = {};
    allTxs.forEach(function (tx) {
      if (tx.type !== 'saida') return;
      var norm = normalizeDesc(tx.description);
      if (!norm) return;
      if (!descMonths[norm]) descMonths[norm] = {};
      descMonths[norm][tx.date.slice(0, 7)] = true;
    });

    var recurring = [];
    var seenKeys = {};

    monthTxs.forEach(function (tx) {
      var norm = normalizeDesc(tx.description);
      var monthsCount = descMonths[norm] ? Object.keys(descMonths[norm]).length : 1;
      var isSubscription = tx.category === 'Assinaturas';
      var isRecurring = Boolean(tx.recurring) || isSubscription || monthsCount >= 2;

      if (isRecurring) {
        var catInfo = fin.getCategoryInfo(tx.category);
        var dedupKey = norm + '|' + tx.category;
        if (!seenKeys[dedupKey]) {
          seenKeys[dedupKey] = true;
          recurring.push({
            id: tx.id,
            description: tx.description,
            category: tx.category,
            essentiality: catInfo.essentiality,
            amountCents: tx.amountCents,
            annualImpactCents: tx.amountCents * 12,
            monthsDetected: monthsCount,
            needsReview: catInfo.essentiality !== 'essential',
            reason: isSubscription
              ? 'Assinatura recorrente — avalie frequência de uso e planos alternativos.'
              : (catInfo.essentiality === 'essential'
                  ? 'Compromisso recorrente essencial — preservado no orçamento.'
                  : 'Despesa recorrente detectada em ' + monthsCount + ' mês(es) — revise custo-benefício.')
          });
        }
      }
    });

    recurring.sort(function (a, b) {
      if (a.needsReview !== b.needsReview) return a.needsReview ? -1 : 1;
      return b.amountCents - a.amountCents;
    });

    return recurring;
  }

  function classifyMonthExpenses(monthTxs, categoryEvaluations, overallEval, summary, financeiro) {
    var fin = financeiro || global.FocusLife.Financeiro;
    var catMap = {};
    categoryEvaluations.forEach(function (c) { catMap[c.name] = c; });

    var overallPct = overallEval.percentage;
    var hasDeficit = summary.incomeCents > 0 && summary.expenseCents > summary.incomeCents;
    var counts = {
      'Essencial': 0,
      'Atenção': 0,
      'Oportunidade de redução': 0,
      'Corte recomendado': 0
    };

    var items = monthTxs
      .filter(function (tx) { return tx.type === 'saida'; })
      .map(function (tx) {
        var catInfo = fin.getCategoryInfo(tx.category);
        var catEval = catMap[tx.category] || { percentage: 0, color: 'verde', exceeded: false };
        var classification = 'Essencial';
        var reason = '';

        if (catInfo.essentiality === 'essential') {
          classification = 'Essencial';
          if (catEval.percentage >= 100) {
            reason = 'Obrigação essencial preservada. Como o teto foi atingido, avalie apenas eficiência de consumo (tarifas/desperdício) sem comprometer o essencial.';
          } else {
            reason = 'Despesa essencial preservada pelo Tesouraço para proteger suas necessidades básicas.';
          }
        } else if (catInfo.essentiality === 'flexible') {
          var isDeliveryOrExtra = /delivery|ifood|restaurante|lanche|uber|99|taxi/i.test(tx.description);
          if (catEval.percentage >= 100 || (overallPct >= 82 && isDeliveryOrExtra) || (hasDeficit && isDeliveryOrExtra)) {
            classification = 'Oportunidade de redução';
            reason = isDeliveryOrExtra
              ? 'Gasto flexível de conveniência em momento de pressão orçamentária; substituir parte por preparo próprio gera economia imediata.'
              : 'Categoria flexível acima do teto; reajuste o ritmo ou revise itens supérfluos dentro dela.';
          } else if (catEval.percentage >= 70 || overallPct >= 70) {
            classification = 'Atenção';
            reason = 'Categoria flexível em faixa de atenção (' + catEval.percentage.toFixed(1).replace('.', ',') + '% do teto).';
          } else {
            classification = 'Essencial';
            reason = 'Gasto necessário dentro de faixa segura do orçamento.';
          }
        } else {
          // Discricionário (Lazer, Compras, Assinaturas, Outros)
          if (catEval.percentage >= 100 || (overallPct >= 82 && catEval.percentage >= 70) || (hasDeficit && catEval.percentage >= 50)) {
            classification = 'Corte recomendado';
            reason = catEval.percentage >= 100
              ? 'Categoria não essencial acima de 100% do teto. Corte ou pausa temporária recomendada no plano de contenção.'
              : 'Orçamento em zona crítica/déficit e gasto não essencial pressionando o saldo.';
          } else if (catEval.percentage >= 70 || overallPct >= 70 || tx.recurring || tx.category === 'Assinaturas') {
            classification = 'Oportunidade de redução';
            reason = (tx.recurring || tx.category === 'Assinaturas')
              ? 'Gasto recorrente não essencial; revisar ou renegociar libera margem mensal.'
              : 'Despesa não essencial em zona de alerta; há espaço claro para redução.';
          } else if (catEval.percentage >= 50) {
            classification = 'Atenção';
            reason = 'Gasto discricionário acima de 50% do teto. Monitore para evitar avanço à zona laranja.';
          } else {
            classification = 'Oportunidade de redução';
            reason = 'Despesa discricionária dentro do limite, mas passível de otimização caso queira acelerar sua poupança.';
          }
        }

        counts[classification] = (counts[classification] || 0) + 1;

        return {
          id: tx.id,
          description: tx.description,
          category: tx.category,
          date: tx.date,
          amountCents: tx.amountCents,
          recurring: tx.recurring,
          classification: classification,
          reason: reason
        };
      });

    items.sort(function (a, b) {
      var order = { 'Corte recomendado': 0, 'Oportunidade de redução': 1, 'Atenção': 2, 'Essencial': 3 };
      if (order[a.classification] !== order[b.classification]) {
        return order[a.classification] - order[b.classification];
      }
      return b.amountCents - a.amountCents;
    });

    return { items: items, counts: counts };
  }

  function buildRecommendationKey(monthKey, ruleCode, subject) {
    return monthKey + '__' + ruleCode + '__' + normalizeDesc(subject).replace(/[^a-z0-9]+/g, '_');
  }

  function analyze(state, monthKey, dependencies) {
    var fin = (dependencies && dependencies.Financeiro) || global.FocusLife.Financeiro;
    var sem = (dependencies && dependencies.Semaforo) || global.FocusLife.Semaforo;

    var summary = fin.getMonthlySummary(state, monthKey);
    var availableBalanceCents = fin.getAvailableBalanceCents(state);
    var budget = sem.evaluateOverallBudget(state, monthKey, fin);
    var monthTxs = fin.getTransactionsForMonth(state, monthKey);
    var recurring = detectRecurringExpenses(state, monthKey, fin);
    var classified = classifyMonthExpenses(monthTxs, budget.categories, budget.overall, summary, fin);
    var decisions = (state && state.tesouracoDecisions) ? state.tesouracoDecisions : {};

    var overallPct = budget.overall.percentage;
    var exceededCategories = budget.categories.filter(function (c) {
      return c.hasLimit && c.percentage >= 100;
    });
    var redCategories = budget.categories.filter(function (c) {
      return c.hasLimit && c.percentage >= 82 && c.percentage < 100;
    });
    var orangeCategories = budget.categories.filter(function (c) {
      return c.hasLimit && c.percentage >= 70 && c.percentage < 82;
    });

    var hasDeficit = summary.incomeCents > 0 && summary.expenseCents > summary.incomeCents;
    var lowBalanceRisk = availableBalanceCents < 0 || (summary.expenseCents > 0 && availableBalanceCents < Math.round(summary.expenseCents * 0.2));

    // Modo Automático do Tesouraço
    var mode = 'normal';
    var modeTitle = 'Monitoramento Inteligente Ativo';
    var modeDescription = 'Seu orçamento está sob controle. O Tesouraço segue monitorando tetos e oportunidades de economia.';
    var autoTriggered = false;

    if (exceededCategories.length > 0) {
      mode = 'contencao_critica';
      autoTriggered = true;
      modeTitle = 'Tesouraço Automático: Plano de Contenção Ativo';
      modeDescription = exceededCategories.length + ' categoria(s) atingiram ou ultrapassaram 100% do teto (' +
        exceededCategories.map(function (c) { return c.name; }).join(', ') +
        '). Plano de contenção iniciado para sua aprovação.';
    } else if (overallPct >= 82 || hasDeficit) {
      mode = 'zona_vermelha';
      autoTriggered = true;
      modeTitle = 'Tesouraço Automático: Alerta de Zona Vermelha (82%+)';
      modeDescription = hasDeficit && overallPct < 82
        ? 'Suas despesas do mês já superaram suas receitas. Recomendamos contenção imediata de gastos não essenciais.'
        : 'O orçamento geral entrou na zona vermelha (' + overallPct.toFixed(1).replace('.', ',') + '%). Ações de contenção geradas para evitar estouro.';
    } else if (overallPct >= 70 || orangeCategories.length > 0 || redCategories.length > 0) {
      mode = 'alerta_preventivo';
      autoTriggered = true;
      modeTitle = 'Tesouraço Automático: Alerta Preventivo (70%+)';
      modeDescription = 'O orçamento atingiu a faixa preventiva (' + overallPct.toFixed(1).replace('.', ',') + '%). Revise categorias pressionadas antes de entrar na zona vermelha.';
    }

    var recommendations = [];

    function pushRec(ruleCode, subject, data) {
      var key = buildRecommendationKey(monthKey, ruleCode, subject);
      var saved = decisions[key];
      recommendations.push({
        key: key,
        ruleCode: ruleCode,
        priority: data.priority,
        classification: data.classification,
        category: data.category,
        title: data.title,
        reason: data.reason,
        estimatedSavingsCents: Math.max(0, Math.round(data.estimatedSavingsCents || 0)),
        status: saved ? saved.status : 'pendente'
      });
    }

    // Regra 1: Categorias que atingiram ou ultrapassaram 100% do teto
    exceededCategories.forEach(function (cat) {
      var excess = Math.max(0, cat.spentCents - cat.limitCents);
      if (cat.essentiality === 'essential') {
        pushRec('ESS_OVER', cat.name, {
          priority: 'alto',
          classification: 'Atenção',
          category: cat.name,
          title: 'Reequilibrar orçamento devido a ' + cat.name + ' (' + cat.percentage.toFixed(0) + '%)',
          reason: cat.name + ' é uma categoria essencial e foi preservada, mas consumiu ' + fin.formatCents(cat.spentCents) +
            ' frente ao teto de ' + fin.formatCents(cat.limitCents) + '. Compense reduzindo supérfluos ou ajuste o teto realista.',
          estimatedSavingsCents: Math.round(cat.spentCents * 0.08)
        });
      } else {
        var cutTarget = excess > 0 ? excess : Math.round(cat.spentCents * 0.25);
        pushRec('CAT_EXCEEDED', cat.name, {
          priority: 'critico',
          classification: 'Corte recomendado',
          category: cat.name,
          title: 'Contenção imediata em ' + cat.name + ' (' + cat.percentage.toFixed(0) + '% do teto)',
          reason: 'Esta categoria ultrapassou o limite mensal de ' + fin.formatCents(cat.limitCents) +
            ' (gasto atual: ' + fin.formatCents(cat.spentCents) + '). Pausar novos gastos não essenciais aqui recupera ' +
            fin.formatCents(cutTarget) + ' no próximo ciclo.',
          estimatedSavingsCents: cutTarget
        });
      }
    });

    // Regra 2: Categorias em zona vermelha (82% - 99.9%) ou laranja (70% - 81.9%)
    redCategories.concat(orangeCategories).forEach(function (cat) {
      if (cat.essentiality === 'essential') return; // Preservar essenciais
      var isRed = cat.percentage >= 82;
      var targetPct = isRed ? 0.20 : 0.15;
      var savings = Math.round(cat.spentCents * targetPct);
      pushRec(isRed ? 'CAT_RED' : 'CAT_ORANGE', cat.name, {
        priority: isRed ? 'alto' : 'preventivo',
        classification: isRed ? 'Corte recomendado' : 'Oportunidade de redução',
        category: cat.name,
        title: (isRed ? 'Freio de contenção em ' : 'Redução preventiva em ') + cat.name + ' (' + cat.percentage.toFixed(1).replace('.', ',') + '%)',
        reason: 'Restam apenas ' + fin.formatCents(Math.max(0, cat.remainingCents)) + ' do teto de ' + fin.formatCents(cat.limitCents) +
          '. Reduzir ' + Math.round(targetPct * 100) + '% dos gastos nessa categoria protege o fechamento do mês.',
        estimatedSavingsCents: savings
      });
    });

    // Regra 3: Gastos recorrentes não essenciais (Assinaturas e repetidos)
    var reviewableRecurring = recurring.filter(function (r) { return r.needsReview; });
    if (reviewableRecurring.length > 0) {
      var topRecs = reviewableRecurring.slice(0, 3);
      topRecs.forEach(function (recItem) {
        var suggestFullCut = (mode === 'contencao_critica' || mode === 'zona_vermelha') && recItem.category === 'Assinaturas';
        var savingsCents = suggestFullCut ? recItem.amountCents : Math.round(recItem.amountCents * 0.5);
        pushRec('REC_REVIEW', recItem.description, {
          priority: (mode === 'contencao_critica' || mode === 'zona_vermelha') ? 'alto' : 'medio',
          classification: suggestFullCut ? 'Corte recomendado' : 'Oportunidade de redução',
          category: recItem.category,
          title: 'Revisar gasto recorrente: ' + recItem.description,
          reason: 'Custo recorrente de ' + fin.formatCents(recItem.amountCents) + '/mês (' + fin.formatCents(recItem.annualImpactCents) +
            '/ano). Avalie se está sendo utilizado o suficiente ou se há plano mais enxuto.',
          estimatedSavingsCents: savingsCents
        });
      });
    }

    // Regra 4: Alerta de déficit ou saldo baixo
    if (hasDeficit) {
      var deficitCents = summary.expenseCents - summary.incomeCents;
      pushRec('DEFICIT_ALERT', monthKey, {
        priority: 'critico',
        classification: 'Corte recomendado',
        category: 'Orçamento Geral',
        title: 'Equilibrar déficit mensal de ' + fin.formatCents(deficitCents),
        reason: 'Suas despesas (' + fin.formatCents(summary.expenseCents) + ') superaram suas receitas (' +
          fin.formatCents(summary.incomeCents) + '). Priorize cortes em Lazer, Compras e Assinaturas até zerar o déficit.',
        estimatedSavingsCents: deficitCents
      });
    } else if (lowBalanceRisk && summary.expenseCents > 0) {
      pushRec('LOW_BAL', monthKey, {
        priority: 'alto',
        classification: 'Atenção',
        category: 'Carteira',
        title: 'Reforçar reserva de liquidez na carteira',
        reason: 'Seu saldo disponível (' + fin.formatCents(availableBalanceCents) +
          ') está baixo em relação ao volume de despesas mensais. Direcione parte das economias sugeridas para caixa.',
        estimatedSavingsCents: Math.round(summary.expenseCents * 0.1)
      });
    }

    // Regra 5: Oportunidade positiva se estiver tudo saudável mas houver despesas flexíveis/discricionárias
    if (recommendations.length === 0 && summary.expenseCents > 0) {
      var discretionaryTotal = 0;
      budget.categories.forEach(function (c) {
        if (c.essentiality === 'discretionary') discretionaryTotal += c.spentCents;
      });
      if (discretionaryTotal > 0) {
        pushRec('OPT_HEALTHY', monthKey, {
          priority: 'preventivo',
          classification: 'Oportunidade de redução',
          category: 'Metas de Poupança',
          title: 'Otimizar 10% dos gastos discricionários para acelerar sua reserva',
          reason: 'Seu orçamento está saudável! Mesmo na zona verde, direcionar 10% de Lazer/Compras/Assinaturas pode gerar ' +
            fin.formatCents(Math.round(discretionaryTotal * 0.1)) + ' extras por mês.',
          estimatedSavingsCents: Math.round(discretionaryTotal * 0.1)
        });
      }
    }

    // Ordenar recomendações por prioridade
    var priorityWeight = { critico: 0, alto: 1, preventivo: 2, medio: 3 };
    recommendations.sort(function (a, b) {
      if (priorityWeight[a.priority] !== priorityWeight[b.priority]) {
        return priorityWeight[a.priority] - priorityWeight[b.priority];
      }
      return b.estimatedSavingsCents - a.estimatedSavingsCents;
    });

    var potentialSavingsCents = 0;
    var approvedSavingsCents = 0;
    var appliedSavingsCents = 0;
    var approvedCount = 0;
    var appliedCount = 0;
    var pendingCount = 0;

    recommendations.forEach(function (rec) {
      if (rec.status !== 'rejeitada') {
        potentialSavingsCents += rec.estimatedSavingsCents;
      }
      if (rec.status === 'aprovada') {
        approvedCount += 1;
        approvedSavingsCents += rec.estimatedSavingsCents;
      } else if (rec.status === 'aplicada') {
        appliedCount += 1;
        appliedSavingsCents += rec.estimatedSavingsCents;
      } else if (rec.status === 'pendente') {
        pendingCount += 1;
      }
    });

    var criticalCategoriesCount = exceededCategories.length + redCategories.length + orangeCategories.length;

    return {
      monthKey: monthKey,
      mode: mode,
      autoTriggered: autoTriggered,
      modeTitle: modeTitle,
      modeDescription: modeDescription,
      overallEval: budget.overall,
      categories: budget.categories,
      summary: summary,
      availableBalanceCents: availableBalanceCents,
      recommendations: recommendations,
      recurringExpenses: recurring,
      classifiedExpenses: classified.items,
      classificationCounts: classified.counts,
      metrics: {
        potentialSavingsCents: potentialSavingsCents,
        approvedSavingsCents: approvedSavingsCents,
        appliedSavingsCents: appliedSavingsCents,
        criticalCategoriesCount: criticalCategoriesCount,
        recurringReviewCount: reviewableRecurring.length,
        approvedCount: approvedCount,
        appliedCount: appliedCount,
        pendingCount: pendingCount
      }
    };
  }

  var api = {
    detectRecurringExpenses: detectRecurringExpenses,
    classifyMonthExpenses: classifyMonthExpenses,
    analyze: analyze
  };

  global.FocusLife = global.FocusLife || {};
  global.FocusLife.Tesouraco = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);