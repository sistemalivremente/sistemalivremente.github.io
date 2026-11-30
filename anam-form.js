/* Espaço LivreMente - perguntas da anamnese (usadas no sistema e na ficha que o responsável preenche pelo link) */
(function () {
  'use strict';
  const TERAPIAS = ['Psicologia', 'Fonoaudiologia', 'Terapia Ocupacional', 'Psicopedagogia', 'Psicomotricidade', 'Musicoterapia', 'Avaliação neuropsicológica', 'Ainda não sei'];
  const PROFISSIONAIS = ['Psicólogo(a)', 'Fonoaudiólogo(a)', 'Terapeuta ocupacional', 'Psicopedagogo(a)', 'Psicomotricista', 'Musicoterapeuta', 'Neuropsicólogo(a)', 'Neuropediatra', 'Psiquiatra infantil', 'Fisioterapeuta', 'Nenhum'];
  /* [chave, pergunta, tipo, opções]. Tipos: texto curto (vazio), 'long', 'opt' (uma), 'multi' (várias). */
  const ANAM = [
    { t: '1. Identificação', f: [['informante', 'Quem respondeu (nome e parentesco)'], ['escola', 'Escola, série e turno'], ['mae', 'Mãe: nome, idade, profissão'], ['pai', 'Pai: nome, idade, profissão'], ['mora_com', 'Quem mora com a criança'], ['responsavel', 'Responsável pelo atendimento e telefone'], ['indicacao', 'Quem indicou a clínica']] },
    { t: '2. Queixa principal', f: [['queixa', 'O que trouxe vocês até aqui? Desde quando? Quem percebeu primeiro (família, escola, médico)?', 'long', true]] },
    { t: '3. Terapias de interesse', f: [['terapias', 'Quais terapias vocês gostariam de fazer conosco?', 'multi', TERAPIAS]] },
    { t: '4. Diagnósticos e laudos', f: [['diagnosticos', 'Tem algum diagnóstico (TEA, TDAH, atraso de fala, outro)? Quem deu e quando?', 'long'], ['laudo', 'Laudo', 'opt', ['Trouxe laudo', 'Vai trazer', 'Não tem']]] },
    { t: '5. Gestação e parto', f: [['gravidez_planejada', 'Gravidez planejada?', 'opt', ['Sim', 'Não']], ['intercorrencias', 'Intercorrências na gestação (sangramento, pressão alta, diabetes, infecções, uso de medicação)', 'long'], ['parto', 'Parto', 'opt', ['Normal', 'Cesárea']], ['semanas', 'Semanas de gestação'], ['peso', 'Peso ao nascer'], ['uti', 'Precisou de UTI neonatal?', 'opt', ['Sim', 'Não']], ['uti_tempo', 'Quanto tempo na UTI']] },
    { t: '6. Desenvolvimento', marcos: ['Sustentou a cabeça', 'Sentou sem apoio', 'Engatinhou', 'Andou', 'Falou as primeiras palavras', 'Juntou duas palavras', 'Tirou a fralda de dia', 'Tirou a fralda à noite'],
      f: [['regressao', 'Houve perda de alguma habilidade que já tinha (parou de falar, de olhar, de brincar)?', 'opt', ['Sim', 'Não']], ['regressao_quando', 'Quando']] },
    { t: '7. Saúde', f: [['medicacoes', 'Medicações em uso e dose'], ['alergias', 'Alergias'], ['internacoes', 'Internações ou cirurgias'], ['convulsoes', 'Convulsões', 'opt', ['Sim', 'Não']], ['audicao', 'Exame de audição', 'opt', ['Normal', 'Alterado', 'Nunca fez']], ['visao', 'Exame de visão', 'opt', ['Normal', 'Alterado', 'Nunca fez']], ['medicos', 'Médicos que acompanham']] },
    { t: '8. Sono', f: [['sono', 'Horário que dorme e acorda. Dorme sozinho(a)? Acorda à noite, ronca, tem pesadelos?', 'long']] },
    { t: '9. Alimentação', f: [['alimentacao', 'Come sozinho(a)? Aceita variedade de alimentos ou é muito seletivo(a)? Engasga com frequência? Usa mamadeira ou chupeta?', 'long']] },
    { t: '10. Comportamento e socialização', f: [['comportamento', 'Como brinca? Brinca com outras crianças? Olha nos olhos quando chamado(a)? Tem crises de choro ou raiva? O que acalma? Movimentos repetitivos ou interesses muito fixos?', 'long']] },
    { t: '11. Escola', f: [['escola_relato', 'Como é a adaptação? Tem mediador(a)? O que a escola relata?', 'long']] },
    { t: '12. Família e rotina', f: [['familia', 'Como é um dia comum? Mudanças recentes (separação, mudança de casa, nascimento de irmão, luto)? Histórico na família de autismo, TDAH, dificuldade de fala ou aprendizagem?', 'long']] },
    { t: '13. Atendimentos anteriores', f: [['anteriores_prof', 'Já foi atendido(a) por algum destes profissionais?', 'multi', PROFISSIONAIS], ['anteriores', 'Conte qual, onde, por quanto tempo e se ainda faz (ou por que parou)', 'long']] },
    { t: '14. Expectativas', f: [['expectativas', 'O que vocês esperam do atendimento?', 'long']] }
  ];
  /* Perguntas das áreas, escritas de forma direta (só na ficha que o responsável preenche). */
  const DIA = { t: '15. Mais sobre o dia a dia', f: [
    ['dia_frustracao', 'Como a criança lida com frustração e com o "não"? Quem coloca os limites em casa?', 'long'],
    ['dia_emocoes', 'Tem medos, ansiedade ou tristeza com frequência? Como é a relação com irmãos e colegas?', 'long'],
    ['dia_telas', 'Quanto tempo por dia usa telas (celular, tablet, TV) e em que horários?', 'long'],
    ['dia_comunicacao', 'Como se comunica hoje (palavras, frases, gestos, apontar, levar o adulto pela mão)? Entende ordens simples?', 'long'],
    ['dia_fala', 'Troca ou omite sons? Gagueja? Repete falas? Respira pela boca? Teve muitas otites? Mastiga bem alimentos sólidos?', 'long'],
    ['dia_independencia', 'Como é a independência pra se vestir, tomar banho, usar o banheiro e comer?', 'long'],
    ['dia_sensorial', 'Se incomoda com barulho, etiqueta de roupa, corte de cabelo ou certas texturas? Busca muito movimento (pular, girar) ou evita?', 'long'],
    ['dia_coordenacao', 'Cai ou esbarra com frequência? Consegue pular, subir escada alternando os pés? Como é pra recortar, pintar e segurar o lápis? Tem preferência de mão?', 'long'],
    ['dia_aprendizagem', 'Como está a leitura, a escrita e a matemática? Já repetiu de ano? Como são as tarefas de casa e quem ajuda?', 'long'],
    ['dia_musica', 'Como reage à música e a sons (acalma, agita, incomoda)? Tem algum som que não tolera?', 'long']
  ] };
  const ORIGEM_RESP = 'responsavel';
  const valor = v => Array.isArray(v) ? v.filter(Boolean).join(', ') : String(v == null ? '' : v);
  window.LM_ANAM = { ANAM, DIA, TERAPIAS, PROFISSIONAIS, ORIGEM_RESP, valor };
})();
