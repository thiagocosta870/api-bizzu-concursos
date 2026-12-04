const express = require('express');
const app = express();


app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});


const editais = [
  {
    id: 1,
    orgao: "SEAP/MA",
    cargo: "Especialista à Assistência Penitenciária - Especialidade: Direito",
    nivel: "Superior",
    dataProva: "2026-12-20",
    materias: [
      {
        nome: "Língua Portuguesa",
        assuntos: [
          "Compreensão e interpretação de textos de gêneros variados", 
          "Reconhecimento de tipos e gêneros textuais", 
          "Domínio da ortografia oficial", 
          "Domínio dos mecanismos de coesão textual", 
          "Emprego de tempos e modos verbais", 
          "Domínio da estrutura morfossintática do período", 
          "Emprego das classes de palavras", 
          "Emprego dos sinais de pontuação", 
          "Concordância verbal e nominal", 
          "Regência verbal e nominal", 
          "Emprego do sinal indicativo de crase", 
          "Colocação dos pronomes átonos", 
          "Reescrita de frases e parágrafos do texto"
        ]
      },
      {
        nome: "Noções de Informática",
        assuntos: [
          "Sistema operacional e software", 
          "Internet: navegação na Internet, conceitos de URL, links, sites, busca e impressão de páginas", 
          "Editor de texto (Microsoft Word)", 
          "Planilha eletrônica (Microsoft Excel)", 
          "Programas antivírus e firewall", 
          "Teclas de atalho"
        ]
      },
      {
        nome: "Ética, Cidadania e Direitos Humanos",
        assuntos: [
          "Ética e moral", 
          "Ética, princípios e valores", 
          "Ética e democracia: exercício da cidadania", 
          "Ética e função pública", 
          "Ética no setor público", 
          "Direitos humanos e responsabilidade do Estado", 
          "Direitos humanos na Constituição Federal", 
          "Política Nacional de Direitos Humanos e políticas de segurança pública voltadas para grupos vulneráveis", 
          "Constituição brasileira e tratados internacionais de direitos humanos (Regras de Nelson Mandela, Pacto de San José da Costa Rica, Regras de Bangkok)"
        ]
      },
      {
        nome: "História do Maranhão",
        assuntos: [
          "França equinocial: expedição de Daniel de La Touche", 
          "Fundação de São Luís e Batalha de Guaxenduba", 
          "Capitães-mores do Maranhão", 
          "Invasão holandesa e Expulsão dos holandeses", 
          "Estado do Maranhão e Grão-Pará: Revolta de Bequimão", 
          "Período do Império: adesão do Maranhão", 
          "Independência do Brasil no contexto do Maranhão e Batalha do Jenipapo", 
          "Balaiada: caracterização e causas do movimento", 
          "Período republicano e Revolução de 1930 no Maranhão", 
          "Principais fatos políticos, econômicos e sociais na segunda metade do século XX e início do século XXI"
        ]
      },
      {
        nome: "Geografia do Maranhão",
        assuntos: [
          "Localização do estado do Maranhão, limites, áreas de proteção ambiental e Parques nacionais", 
          "Climas do Maranhão: pluviosidade e temperatura", 
          "Geomorfologia: planaltos, planícies e baixadas", 
          "Bacias dos rios limítrofes e genuinamente maranhenses", 
          "Principais formações vegetais: floresta, cerrado e cocais", 
          "Geografia da população", 
          "Agricultura maranhense e caracterização da pecuária", 
          "Extrativismo: vegetal, animal e mineral", 
          "Parque industrial e Setor terciário", 
          "Malha viária, Portos e aeroportos", 
          "Cultura maranhense"
        ]
      },
      {
        nome: "Atualidades",
        assuntos: [
          "Tópicos relevantes e atuais de segurança, transportes, política, economia, sociedade, educação, saúde, cultura, tecnologia, energia, relações internacionais, desenvolvimento sustentável e ecologia"
        ]
      },
      {
        nome: "Direito Administrativo",
        assuntos: [
          "Estado, governo e administração pública", 
          "Direito administrativo: conceito, objeto e fontes", 
          "Ato administrativo", 
          "Agentes públicos", 
          "Poderes da administração pública", 
          "Regime jurídico administrativo", 
          "Responsabilidade civil do Estado", 
          "Serviços públicos", 
          "Organização administrativa", 
          "Controle da administração pública", 
          "Lei nº 9.784/1999 e suas alterações (processo administrativo)", 
          "Lei nº 14.133/2021 e suas alterações (licitações e contratos administrativos)"
        ]
      },
      {
        nome: "Direito Constitucional",
        assuntos: [
          "Aplicabilidade das normas constitucionais", 
          "Constituição da República Federativa do Brasil de 1988: Princípios fundamentais", 
          "Direitos e garantias fundamentais", 
          "Organização político-administrativa do Estado", 
          "Poder Legislativo", 
          "Poder Executivo", 
          "Poder Judiciário", 
          "Funções essenciais à justiça"
        ]
      },
      {
        nome: "Direito Civil",
        assuntos: [
          "Lei de introdução às normas do direito brasileiro", 
          "Pessoas naturais", 
          "Pessoas jurídicas", 
          "Bens", 
          "Fato jurídico", 
          "Negócio jurídico", 
          "Atos jurídicos lícitos e ilícitos", 
          "Prescrição e decadência", 
          "Prova do fato jurídico", 
          "Contratos"
        ]
      },
      {
        nome: "Direito Penal",
        assuntos: [
          "Princípios aplicáveis ao direito penal", 
          "Aplicação da lei penal", 
          "Ilicitude", 
          "Culpabilidade", 
          "Concurso de pessoas", 
          "Penas", 
          "Ação penal", 
          "Punibilidade e causas de extinção", 
          "Prescrição", 
          "Crimes contra a fé pública", 
          "Crimes contra a administração pública", 
          "Lei de abuso de autoridade, lavagem de dinheiro, licitações e responsabilidade fiscal"
        ]
      },
      {
        nome: "Direito Processual Penal",
        assuntos: [
          "Processo penal brasileiro e constitucional", 
          "Sistemas e princípios fundamentais", 
          "Aplicação da lei processual", 
          "Fase pré-processual e inquérito policial", 
          "Processo, procedimento e relação jurídica processual", 
          "Ação penal e Ação civil ex delicto", 
          "Jurisdição e competência", 
          "Prova", 
          "Juiz, Ministério Público, acusado, defensor, assistentes e auxiliares da justiça", 
          "Prisão, medidas cautelares e liberdade provisória", 
          "Citações, intimações e atos processuais", 
          "Processo comum e Procedimentos especiais", 
          "Prazos, Nulidades e Recursos em geral", 
          "Habeas corpus e normas processuais da Lei de Execução Penal"
        ]
      },
      {
        nome: "Legislação Extravagante",
        assuntos: [
          "Lei Antitortura (Lei nº 9.455/1997)", 
          "Estatuto do Desarmamento (Lei nº 10.826/2003)", 
          "Lei Anticorrupção (Lei nº 12.846/2013)", 
          "Organizações criminosas (Lei nº 12.850/2013)", 
          "Pacote Anticrime (Lei nº 13.964/2019)", 
          "Lei de Execução Penal (Lei nº 7.210/1984)", 
          "Crimes hediondos (Lei nº 8.072/1990)", 
          "Prisão temporária (Lei nº 7.960/1989)", 
          "Tráfico ilícito de drogas (Lei nº 11.343/2006)", 
          "Lei de Improbidade Administrativa (Lei nº 8.429/1992)", 
          "Crime de racismo (Lei nº 7.716/1989)", 
          "Estatuto da Pessoa Idosa (Lei nº 10.741/2003)", 
          "Lei Maria da Penha (Lei nº 11.340/2006)", 
          "Estatuto da Pessoa com Deficiência (Lei nº 13.146/2015)", 
          "Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018)", 
          "Sistema Único de Segurança Pública e Política Nacional de Segurança Pública"
        ]
      }
    ]
  },

    {
    id: 2,
    orgao: "Polícia Militar do Espírito Santo (PMES)",
    cargo: "Soldado Combatente (QPMP-C)",
    nivel: "Médio",
    dataProva: "2026-09-27",
    materias: [
      {
        nome: "Língua Portuguesa",
        assuntos: [
          "Compreensão, interpretação e inferências de textos",
          "Tipologia e Gêneros textuais",
          "Variação Linguística",
          "O processo de comunicação e as funções da linguagem",
          "Relações semântico lexicais (metáfora, metonímia, antonímia, sinonímia, etc.)",
          "Norma ortográfica",
          "Morfossintaxe das classes de palavras e seus empregos",
          "Verbo",
          "Concordância verbal e nominal",
          "Regência nominal e verbal",
          "Coesão e Coerência textuais",
          "Sintaxe (relações sintático-semânticas, período simples e composto)",
          "Pontuação",
          "Funções do 'que' e do 'se'",
          "Fonética e Fonologia (som, fonema, encontros vocálicos, consonantais e dígrafos)",
          "Formação de palavras",
          "Uso da crase"
        ]
      },
      {
        nome: "Raciocínio Lógico e Matemático",
        assuntos: [
          "Raciocínio Lógico: Proposições Lógicas, Tabelas Verdade e Argumentação Lógica",
          "Raciocínio Lógico: Sequências Lógicas e Diagramas Lógicos",
          "Raciocínio Lógico: Raciocínio Dedutivo e Indutivo",
          "Matemática (Aritmética): Operações básicas, frações, decimais, porcentagens, razões e proporções",
          "Matemática (Álgebra): Equações, inequações, expressões algébricas, fatoração e sistemas lineares",
          "Matemática (Geometria): Conceitos básicos, ângulos, perímetros, áreas de figuras planas e volumes",
          "Matemática (Trigonometria): Seno, cosseno, tangente e resolução de triângulos",
          "Probabilidade e Estatística: Eventos, médias, medianas, moda, desvio padrão e interpretação de gráficos",
          "Matemática Financeira: Juros simples e compostos, descontos e amortizações",
          "Raciocínio Matemático: Resolução de problemas com análise lógica e interpretação"
        ]
      },
      {
        nome: "Geografia Geral, Brasil e do Espírito Santo",
        assuntos: [
          "Geral: Movimentos da Terra e organização do espaço geográfico",
          "Geral: Paisagens mundiais, litosfera, continentes, oceanos, relevo, minerais, rochas e solos",
          "Brasil: Regiões, divisão político-administrativa, clima, biomas, relevo e hidrografia",
          "Brasil: Aspectos econômicos e sociais, problemas ambientais, conservação, questões atuais e geopolítica",
          "Espírito Santo: Localização, divisão territorial, relevo e geomorfologia",
          "Espírito Santo: Clima, vegetação, recursos hídricos e preservação dos mananciais",
          "Espírito Santo: Aspectos econômicos, sociais, infraestrutura, transportes, turismo e patrimônio cultural",
          "Espírito Santo: Questões ambientais e políticas de sustentabilidade"
        ]
      },
      {
        nome: "História do Brasil e do Espírito Santo",
        assuntos: [
          "Brasil Colonial: Descobrimento, colonização, exploração econômica, sociedade e resistências",
          "Brasil Império: Primeiro Reinado, Período Regencial e Segundo Reinado",
          "Brasil República: República Velha, Era Vargas, Ditadura Militar e redemocratização",
          "História das Relações Internacionais: Guerras, alianças, tratados e organizações",
          "Brasil: Movimentos sociais, culturais e história econômica e social",
          "Espírito Santo: Colonização, povoamento e povos indígenas",
          "Espírito Santo: Ciclo do Ouro e Ciclo do Café",
          "Espírito Santo: Período Imperial, República Velha, Era Vargas e Ditadura Militar",
          "Espírito Santo: Desenvolvimento econômico, social, movimentos culturais e governança",
          "Espírito Santo: Preservação da memória e patrimônio cultural"
        ]
      }
    ]
  },


{
    id: 3,
    orgao: "Polícia Civil do Maranhão (PCMA)",
    cargo: "Delegado de Polícia Civil - 3ª Classe",
    nivel: "Superior",
    dataProva: "2026-11-01",

    materias: [
      {
        nome: "Direito Digital",
        assuntos: [
          "Aspectos Introdutórios e A Sociedade da tecnologia e informação",
          "Marco Civil da Internet: Fundamentos, princípios e responsabilidade",
          "LGPD: Princípios, direitos do titular, tratamento e violação de dados",
          "Regulamentação (ANPD)",
          "Direito Digital no Âmbito Cível e Consumerista (Startups, Contratos, Assinatura Eletrônica)",
          "Direito Digital e Novas Tecnologias (Blockchain, Criptomoedas, IoT, Big Data, Metaverso)",
          "Direito digital no campo processual (Processo eletrônico, Jurimetria, Legal design)"
        ]
      },
      {
        nome: "Direito Civil",
        assuntos: [
          "Lei de Introdução às Normas do Direito Brasileiro (LINDB)",
          "Pessoas naturais e jurídicas, Domicílio e Direitos da personalidade",
          "Bens e Fato jurídico (Negócio jurídico, validade e invalidade)",
          "Prescrição e decadência",
          "Direito das coisas, Posse e Propriedade",
          "Responsabilidade civil e Obrigação de indenizar",
          "Direito de Empresa",
          "Legislação complementar (Recuperação Judicial, Liberdade Econômica)"
        ]
      },
      {
        nome: "Direito Processual Civil",
        assuntos: [
          "Jurisdição e Ação (Características, equivalentes jurisdicionais)",
          "Jurisdição constitucional das liberdades (Habeas corpus, Mandado de Segurança, Ação Civil Pública)",
          "Competência interna e internacional, Modificações e Homologação de sentença estrangeira",
          "Tutela Provisória (Urgência e evidência)",
          "Poder geral de cautela"
        ]
      },
      {
        nome: "Direito Agrário",
        assuntos: [
          "Teoria geral do Direito Agrário e Função social da Propriedade",
          "Processo de desapropriação para fins de reforma agrária",
          "Regularização Fundiária",
          "Terras Indígenas e Quilombolas",
          "Contratos Agrários típicos e atípicos"
        ]
      },
      {
        nome: "Direito Ambiental",
        assuntos: [
          "Princípios e Meio ambiente na Constituição Federal",
          "Legislação florestal e Legislação de unidades de conservação",
          "Poder de polícia ambiental (Crimes, Infrações e Licenciamento)",
          "Organizações dos sistemas (SISNAMA e SNUC)",
          "Responsabilidade ambiental e Unidades de Conservação no Maranhão"
        ]
      },
      {
        nome: "Direito Administrativo",
        assuntos: [
          "Conceito, fontes e regime jurídico-administrativo",
          "Administração pública (Direta e Indireta) e Órgãos públicos",
          "Atos administrativos (Requisitos, atributos, classificação, anulação e revogação)",
          "Poderes e deveres da administração pública",
          "Serviços públicos e Intervenção do Estado",
          "Bens públicos e Licitações (Modalidades e procedimentos)",
          "Contratos administrativos, Convênios e consórcios",
          "Controle e responsabilização da administração",
          "Agentes públicos e Sistemas administrativos",
          "Agências reguladoras e Processo administrativo",
          "Legislação Complementar (Lei de Licitações, Anticorrupção, Improbidade)"
        ]
      },
      {
        nome: "Direito Constitucional",
        assuntos: [
          "Teoria da Constituição, Classificações e Poder constituinte",
          "Controle de constitucionalidade e Interpretação constitucional",
          "Direitos e deveres fundamentais (Garantias individuais, coletivos e sociais)",
          "Organização político-administrativa do Estado",
          "Organização dos Poderes (Legislativo, Executivo e Judiciário)",
          "Defesa do Estado e Segurança pública",
          "Sistema Tributário Nacional e Finanças públicas",
          "Ordem econômica e financeira",
          "Constituição do Estado do Maranhão"
        ]
      },
      {
        nome: "Medicina Legal",
        assuntos: [
          "Perícia Médico-Legal e Documentos médico-legais (Laudos, atestados)",
          "Traumatologia Forense (Lesões por ação contundente, armas brancas e de fogo)",
          "Asfixiologia Forense",
          "Tanatologia Forense (Causas da morte, cronotanatognose e necropsia)",
          "Sexologia Forense (Crimes sexuais, aborto, infanticídio)",
          "Toxicologia Forense",
          "Psicopatologia Forense (Imputabilidade e capacidade civil)"
        ]
      },
      {
        nome: "Direitos Humanos",
        assuntos: [
          "Conceito, Evolução e Características (Dimensões/Gerações)",
          "Direito Internacional dos Direitos Humanos e o Direito Brasileiro",
          "Sistema Global (ONU, Pactos Internacionais)",
          "Sistema Regional Interamericano (OEA, Pacto de San José da Costa Rica)",
          "Controle de Convencionalidade",
          "Direitos Humanos na Constituição Federal de 1988",
          "Direitos e Proteção de Grupos Vulneráveis",
          "Direitos Humanos e Atividade Policial (Regras de Mandela e Uso da Força)"
        ]
      },
      {
        nome: "Direito Penal",
        assuntos: [
          "Princípios, evolução, escolas penais e aplicação da lei penal",
          "Teoria geral do crime (Fato típico, Ilicitude e Culpabilidade)",
          "Concurso de pessoas",
          "Teoria geral da pena e Extinção de punibilidade",
          "Crimes contra a pessoa e contra o patrimônio",
          "Crimes contra a dignidade sexual e contra a família",
          "Crimes contra a fé pública e contra a administração pública",
          "Disposições constitucionais e Jurisprudência dos tribunais superiores"
        ]
      },
      {
        nome: "Direito Processual Penal",
        assuntos: [
          "Sistemas de processo penal e Aplicação da lei processual",
          "Inquérito policial e Ação penal",
          "Competência e Questões incidentes",
          "Provas (Teoria geral, Meios de prova, Busca e apreensão)",
          "Sujeitos do processo",
          "Prisão, medidas cautelares e liberdade provisória",
          "Citação, intimação e Sentença criminal",
          "Nulidades e Recursos em geral",
          "Juizados especiais criminais e Termo circunstanciado"
        ]
      },
      {
        nome: "Legislação Penal e Processual Penal Especial",
        assuntos: [
          "Contravenções Penais e Lei das Organizações Criminosas",
          "Crimes de Trânsito, Ambientais e contra a Ordem Tributária",
          "Crimes Hediondos, Tortura e Tráfico de Drogas",
          "Estatuto do Desarmamento e Abuso de Autoridade",
          "Estatuto da Criança e do Adolescente, Estatuto do Idoso e Lei Maria da Penha",
          "Interceptação Telefônica e Lavagem de Dinheiro",
          "Lei Anticorrupção e Lei de Execução Penal",
          "Lei Brasileira de Inclusão, Lei Antiterrorismo e Crimes de informática"
        ]
      },
      {
        nome: "Criminologia",
        assuntos: [
          "Conceito, métodos empíricos e interdisciplinaridade",
          "Objetos da criminologia: delito, delinquente, vítima e controle social",
          "Funções da criminologia e política criminal",
          "Modelos teóricos da criminologia",
          "Prevenção da infração penal (Prevenção primária, secundária e terciária)"
        ]
      }
    ]
  },


{
    id: 4,
    orgao: "Prefeitura de Aracaju (GMA)",
    cargo: "Guarda Municipal de Aracaju",
    nivel: "Médio",
    dataProva: "2026-09-13",
    materias: [
      {
        nome: "Língua Portuguesa",
        assuntos: [
          "Leitura, compreensão e interpretação de textos",
          "Estruturação do texto e dos parágrafos",
          "Articulação textual (pronomes, expressões referenciais, nexos)",
          "Significação contextual de palavras",
          "Emprego de tempos e modos verbais",
          "Ortografia oficial e acentuação gráfica",
          "Sintaxe de regência e concordância",
          "Crase"
        ]
      },
      {
        nome: "Raciocínio Lógico",
        assuntos: [
          "Estruturas lógicas e lógica de argumentação",
          "Proposições (conectivos, tabelas-verdade, equivalências e negações)",
          "Diagramas lógicos e operações com conjuntos",
          "Sequências lógicas (numéricas, alfabéticas e figurais)",
          "Problemas aritméticos, geométricos e matriciais"
        ]
      },
      {
        nome: "Noções de Informática",
        assuntos: [
          "Conceitos básicos de sistemas operacionais (Windows e Linux)",
          "Principais aplicativos para edição de textos, planilhas e apresentações",
          "Conceitos de internet e intranet",
          "Ferramentas e aplicativos de navegação e correio eletrônico",
          "Segurança da informação (vírus, backup, firewalls)"
        ]
      },
      {
        nome: "Atualidades",
        assuntos: [
          "Tópicos atuais e relevantes de diversas áreas (política, economia, sociedade, educação, tecnologia e segurança pública) ocorridos nos últimos meses no Brasil e no mundo"
        ]
      },
      {
        nome: "Conhecimentos sobre Aracaju/SE",
        assuntos: [
          "História e patrimônio histórico do município",
          "Formação e evolução urbana da capital",
          "Aspectos geográficos e demográficos",
          "Dinâmica econômica regional e a formação da Região Metropolitana de Aracaju"
        ]
      },
      {
        nome: "Noções de Direito Constitucional",
        assuntos: [
          "Princípios fundamentais da República",
          "Direitos e garantias fundamentais (individuais, coletivos e sociais)",
          "Nacionalidade e direitos políticos",
          "Organização do Estado e dos Poderes",
          "Artigo 144 da Constituição Federal (Segurança Pública, com foco específico nas atribuições constitucionais das Guardas Municipais)"
        ]
      },
      {
        nome: "Noções de Direito Administrativo",
        assuntos: [
          "Conceito, fontes e princípios da Administração Pública",
          "Atos administrativos (conceito, requisitos, atributos e invalidação)",
          "Agentes públicos (direitos, deveres e responsabilidades)",
          "Poderes administrativos (poder hierárquico, disciplinar, regulamentar e de polícia)"
        ]
      },
      {
        nome: "Noções de Direito Penal e Processo Penal",
        assuntos: [
          "Aplicação da lei penal",
          "Conceito de crime e seus elementos (fato típico, ilícito e culpável)",
          "Crimes contra a pessoa e contra o patrimônio",
          "Crimes contra a Administração Pública",
          "Prisões (em flagrante e preventivas)"
        ]
      },
      {
        nome: "Direitos Humanos",
        assuntos: [
          "Conceito, evolução histórica e princípios gerais",
          "Declaração Universal dos Direitos Humanos (DUDH)",
          "Direitos Humanos na Constituição Federal de 1988",
          "Proteção aos grupos vulneráveis"
        ]
      },
      {
        nome: "Legislação Extravagante",
        assuntos: [
          "Estatuto Geral das Guardas Municipais (Lei Federal nº 13.022/2014)",
          "Estatuto do Desarmamento (Lei Federal nº 10.826/2003) focado no porte de armas para guardas",
          "Lei de Abuso de Autoridade (Lei Federal nº 13.869/2019)",
          "Estatuto da Criança e do Adolescente (ECA - Lei Federal nº 8.069/1990)",
          "Lei Maria da Penha (Lei Federal nº 11.340/2006)"
        ]
      },
      {
        nome: "Legislação Municipal de Aracaju",
        assuntos: [
          "Estrutura organizacional e regime funcional da Guarda Municipal de Aracaju",
          "Leis municipais recentes do edital relativas à SSM (Secretaria de Segurança Municipal)",
          "Estatuto dos Servidores Públicos do Município de Aracaju (Lei Complementar nº 153/2016)"
        ]
      }
    ]
  },


  {
    id: 5,
    orgao: "PROCON/AL",
    cargo: "Fiscal de Defesa do Consumidor",
    nivel: "Superior",
    dataProva: "2026-11-29",    
    materias: [
      {
        nome: "Língua Portuguesa",
        assuntos: [
          "Compreensão e interpretação de textos",
          "Tipologia e gêneros textuais",
          "Ortografia oficial e acentuação gráfica",
          "Emprego do sinal indicativo de crase",
          "Regência nominal e verbal",
          "Concordância nominal e verbal"
        ]
      },
      {
        nome: "Matemática Financeira e Raciocínio Lógico",
        assuntos: [
          "Estruturas lógicas e diagramas lógicos",
          "Juros simples e compostos",
          "Taxas de juros e rendimentos",
          "Sistemas de amortização"
        ]
      },
      {
        nome: "Estatística",
        assuntos: [
          "Noções de amostragem",
          "Medidas de tendência central (média, mediana e moda)",
          "Representação gráfica e distribuições de frequência"
        ]
      },
      {
        nome: "Noções de Informática",
        assuntos: [
          "Conceitos de sistemas operacionais (Windows e Linux)",
          "Redes de computadores, internet e computação em nuvem",
          "Segurança da informação (vírus, backup e proteção)",
          "Ferramentas de escritório (edição de textos e planilhas)"
        ]
      },
      {
        nome: "Conhecimentos sobre o Estado de Alagoas",
        assuntos: [
          "Aspectos históricos e culturais de Alagoas",
          "Aspectos geográficos e ambientais do estado",
          "Aspectos econômicos e sociais de Alagoas"
        ]
      },
      {
        nome: "Direito do Consumidor (CDC)",
        assuntos: [
          "Disposições gerais e princípios do Código de Defesa do Consumidor",
          "Direitos básicos do consumidor",
          "Proteção à saúde e segurança",
          "Responsabilidade pelo fato e pelo vício do produto ou serviço",
          "Práticas comerciais e proteção contratual",
          "Sanções administrativas e infrações penais"
        ]
      },
      {
        nome: "Educação para o Consumo",
        assuntos: [
          "Consumo sustentável e consciente",
          "Prevenção e tratamento do superendividamento",
          "Cidadania e consumo",
          "Transparência e direito à informação"
        ]
      },
      {
        nome: "Noções de Metrologia e Fiscalização de Produtos",
        assuntos: [
          "Sistema de pesos e medidas",
          "Normas para embalagens e rotulagem",
          "Competências do INMETRO e do IPEM",
          "Procedimentos de verificação, fiscalização e certificação"
        ]
      },
      {
        nome: "Atendimento ao Público e Mediação de Conflitos",
        assuntos: [
          "Técnicas de atendimento ao público e postura profissional",
          "Comunicação eficaz e assertiva",
          "Resolução e mediação de conflitos",
          "Técnicas de conciliação nas relações de consumo"
        ]
      },
      {
        nome: "Noções de Microeconomia",
        assuntos: [
          "Estruturas de mercado",
          "Teoria da oferta e da demanda",
          "Comportamento do consumidor e equilíbrio de mercado",
          "Concorrência e regulação de mercados"
        ]
      }
    ]
  },

  {
    id: 6,
    orgao: "OAB (Ordem dos Advogados do Brasil)",
    cargo: "Exame de Ordem Unificado - 1ª Fase",
    nivel: "Superior em Direito",
    dataProva: "2027-01-10",
    materias: [
      {
        nome: "Ética Profissional",
        assuntos: [
          "Estatuto da Advocacia e da OAB",
          "Regulamento Geral",
          "Código de Ética e Disciplina da OAB"
        ]
      },
      {
        nome: "Direito Constitucional",
        assuntos: [
          "Constituição: conceito, classificação e elementos",
          "Dos Direitos e Garantias Fundamentais",
          "Organização do Estado e dos Poderes",
          "Controle de Constitucionalidade (ADI, ADC, ADPF)",
          "Ações Constitucionais (Habeas Corpus, Mandado de Segurança, etc.)"
        ]
      },
      {
        nome: "Direito Civil",
        assuntos: [
          "Pessoa natural e Direitos da personalidade",
          "Bens e Fatos, Atos e Negócios Jurídicos",
          "Teoria Geral das Obrigações",
          "Teoria do Contrato e Contratos em espécie",
          "Teoria da Responsabilidade civil",
          "Posse e Propriedade (Direitos Reais)",
          "Direito de Família (Casamento, União Estável, Parentesco)",
          "Sucessão em Geral (Legítima e Testamentária)"
        ]
      },
      {
        nome: "Direito Processual Civil",
        assuntos: [
          "Teoria geral do processo (Jurisdição, Ação e Processo)",
          "Sujeitos do processo, Competência e Atos processuais",
          "Tutela Provisória (Urgência e Evidência)",
          "Processo de Conhecimento e Providências preliminares",
          "Provas e Decisão judicial (Coisa julgada)",
          "Teoria geral dos recursos e recursos em espécie",
          "Teoria geral da execução e Cumprimento de Sentença"
        ]
      },
      {
        nome: "Direito Administrativo",
        assuntos: [
          "Princípios, fontes e interpretação",
          "Atividade e estrutura administrativa (Organização)",
          "Poderes administrativos",
          "Atos administrativos (atributos, espécies e extinção)",
          "Licitações e contratos (Lei 8.666/93 e Lei 14.133/2021)",
          "Agentes públicos e Serviços públicos",
          "Responsabilidade civil do Estado",
          "Improbidade administrativa (Lei 8.429/92)"
        ]
      },
      {
        nome: "Direito Penal",
        assuntos: [
          "Princípios penais e constitucionais",
          "Aplicação da Lei Penal (Tempo e Espaço)",
          "Teoria Geral do Delito (Tipicidade, Antijuridicidade, Culpabilidade)",
          "Concurso de Pessoas e Erro",
          "Penas e seus critérios de aplicação",
          "Causas Extintivas de Punibilidade",
          "Crimes em espécie (contra a pessoa, patrimônio, fé pública e administração)"
        ]
      },
      {
        nome: "Direito Processual Penal",
        assuntos: [
          "Princípios e Sistemas processuais penais",
          "Inquérito Policial e Ação Penal",
          "Jurisdição e Competência",
          "Direito Probatório",
          "Da Prisão e demais Medidas Cautelares (Liberdade Provisória)",
          "Procedimentos do CPP e Nulidades",
          "Recursos e Ações Autônomas de Impugnação"
        ]
      },
      {
        nome: "Direito do Trabalho",
        assuntos: [
          "Princípios e Fontes do Direito do Trabalho",
          "Relação de trabalho e relação de emprego",
          "Duração do trabalho (Jornada, Repousos, Férias)",
          "Remuneração e salário",
          "Alteração, Interrupção e suspensão do contrato",
          "Cessação do contrato de emprego e Estabilidade",
          "Direito Coletivo do Trabalho e Liberdade sindical"
        ]
      },
      {
        nome: "Direito Processual do Trabalho",
        assuntos: [
          "Organização da Justiça do Trabalho e Competência",
          "Partes, procuradores e litisconsórcio",
          "Atos, termos e prazos processuais",
          "Audiência, Resposta e Provas",
          "Sistema recursal trabalhista",
          "Execução Trabalhista e Liquidação da Sentença"
        ]
      },
      {
        nome: "Direito Empresarial",
        assuntos: [
          "Do Direito de Empresa e do Empresário",
          "Da Sociedade (Simples, Limitada, Anônima)",
          "Dos Títulos de Crédito",
          "Da Recuperação Judicial, Extrajudicial e da Falência",
          "Dos Contratos Empresariais e Propriedade Industrial"
        ]
      },
      {
        nome: "Direito Tributário",
        assuntos: [
          "Princípios tributários",
          "Limitações ao poder de tributar",
          "Tributo (definição e classificação)",
          "Obrigação Tributária e Responsabilidade",
          "Crédito Tributário (Constituição, Suspensão, Extinção e Exclusão)"
        ]
      },
      {
        nome: "Direitos Humanos",
        assuntos: [
          "Conceito, Evolução e Características",
          "Sistema Global (ONU)",
          "Sistema Regional Interamericano (OEA e Pacto de San José da Costa Rica)",
          "Direitos Humanos na Constituição Federal de 1988"
        ]
      },
      {
        nome: "Direito Ambiental",
        assuntos: [
          "Princípios e Meio ambiente na Constituição Federal",
          "Legislação florestal e Unidades de conservação",
          "Poder de polícia ambiental (Crimes, Infrações e Licenciamento)"
        ]
      },
      {
        nome: "Direito da Criança e do Adolescente",
        assuntos: [
          "Doutrina da proteção integral (Estatuto da Criança e do Adolescente)",
          "Direitos Fundamentais da Criança e do Adolescente",
          "Medidas de proteção e Medidas socioeducativas"
        ]
      },
      {
        nome: "Direito do Consumidor",
        assuntos: [
          "Disposições gerais e princípios do Código de Defesa do Consumidor",
          "Direitos básicos do consumidor",
          "Responsabilidade pelo fato e pelo vício do produto ou serviço",
          "Práticas comerciais e proteção contratual"
        ]
      },
      {
        nome: "Direito Internacional",
        assuntos: [
          "Conceitos e Fontes do Direito Internacional",
          "Nacionalidade, Condição do Estrangeiro e Extradição",
          "Direito Internacional Privado e Conflito de Leis no Espaço"
        ]
      },
      {
        nome: "Filosofia do Direito",
        assuntos: [
          "Principais correntes filosóficas do Direito",
          "Ética, Moral e Direito",
          "Teoria da Justiça e Hermenêutica Jurídica"
        ]
      },
      {
        nome: "Direito Financeiro",
        assuntos: [
          "Sistema Orçamentário e Finanças Públicas",
          "Receitas e Despesas Públicas",
          "Lei de Responsabilidade Fiscal"
        ]
      },
      {
        nome: "Direito Previdenciário",
        assuntos: [
          "Seguridade Social (Saúde, Previdência e Assistência Social)",
          "Regime Geral de Previdência Social (RGPS)",
          "Benefícios Previdenciários e Custeio"
        ]
      },
      {
        nome: "Direito Eleitoral",
        assuntos: [
          "Princípios do Direito Eleitoral e Direitos Políticos",
          "Justiça Eleitoral (Organização e Competência)",
          "Partidos Políticos, Elegibilidade e Inelegibilidade"
        ]
      }
    ]
  },

  {
    id: 7,
    orgao: "OAB (Ordem dos Advogados do Brasil)",
    cargo: "Exame de Ordem Unificado - 2ª Fase (Direito Penal)",
    nivel: "Superior em Direito",
    dataProva: "2027-02-28",
    materias: [
      {
        nome: "Peça Prático-Profissional",
        assuntos: [
          "Identificação da peça adequada ao caso prático.",
          "Endereçamento e Competência.",
          "Teses de Direito Material e Processual.",
          "Estruturação dos Pedidos."
        ]
      },
      {
        nome: "Direito Penal",
        assuntos: [
          "História do Direito Penal.",
          "Criminologia.",
          "Política Criminal.",
          "Princípios penais e constitucionais.",
          "Interpretação e integração da lei penal. Analogia.",
          "Norma penal. Classificação e espécie das infrações penais. Concurso aparente de normas.",
          "Aplicação da Lei Penal. Lei Penal no Tempo. Lei Penal no Espaço.",
          "Teoria Geral do Delito. Conduta. Relação de Causalidade. Teoria da imputação objetiva. Tipo penal doloso. Tipo penal culposo. Tipicidade. Antijuridicidade. Culpabilidade. Condições objetivas de punibilidade e escusas absolutórias. Consumação e tentativa. Desistência Voluntária. Arrependimento eficaz. Arrependimento posterior. Crime impossível.",
          "Erro. Erro de tipo. Erro de proibição. Erro de tipo permissivo.",
          "Concurso de Pessoas.",
          "Penas e seus critérios de aplicação.",
          "Origens e Finalidades da pena. Teorias da pena. Espécies de penas. Aplicação da pena. Concurso de crimes. Suspensão condicional da pena.",
          "Efeitos da condenação.",
          "Reabilitação.",
          "Medidas de segurança. Execução das medidas de segurança.",
          "Causas Extintivas de Punibilidade.",
          "Ação Penal.",
          "Crimes em espécie.",
          "Execução Penal. Lei 7.210/84. Livramento condicional. Progressão e regressão de regime. Remição. Detração. Incidentes de execução.",
          "Súmulas e Precedentes qualificados dos Tribunais Superiores.",
          "Legislação Penal Extravagante. Leis Penais Especiais."
        ]
      },
      {
        nome: "Direito Processual Penal",
        assuntos: [
          "Princípios constitucionais e processuais penais.",
          "Sistemas processuais penais.",
          "Aplicação da lei processual penal. Interpretação e integração da lei processual penal. A lei processual penal no tempo e no espaço.",
          "Imunidades processuais penais.",
          "Inquérito Policial.",
          "Ação Penal. Denúncia, Queixa-crime e representação. Espécies de ação penal.",
          "Ação Civil ex delicto.",
          "Jurisdição e Competência.",
          "Questões e Processos Incidentes.",
          "Direito Probatório.",
          "Do Juiz, do Ministério Público, do Acusado e Defensor, dos Assistentes e Auxiliares da Justiça.",
          "Atos de comunicação no processo. Das citações e intimações.",
          "Atos judiciais. Despacho, decisão e sentença.",
          "Da Prisão e demais Medidas Cautelares.",
          "Liberdade Provisória.",
          "Procedimentos do CPP.",
          "Procedimentos especiais na legislação extravagante.",
          "Nulidades.",
          "Legislação extravagante.",
          "Recursos.",
          "Ações Autônomas de Impugnação.",
          "Disposições gerais do Código de Processo Penal.",
          "Institutos de execução penal.",
          "Graça, anistia e indulto.",
          "Legislação Processual Penal Extravagante.",
          "Súmulas e Precedentes qualificados dos Tribunais Superiores.",
          "Procedimentos de investigação criminal; Acordo de não persecução penal; Audiência de custódia; Exame de corpo de delito, perícias e cadeia de custódia da prova."
        ]
      }
    ]
  },
  {
    id: 8,
    orgao: "OAB (Ordem dos Advogados do Brasil)",
    cargo: "Exame de Ordem Unificado - 2ª Fase (Direito do Trabalho)",
    nivel: "Superior em Direito",
    dataProva: "2027-02-28",
    materias: [
      {
        nome: "Peça Prático-Profissional",
        assuntos: [
          "Identificação da peça (Reclamação Trabalhista, Contestação, Recursos).",
          "Endereçamento, Fundamentação Legal e Súmulas do Tribunal Superior do Trabalho.",
          "Cálculo e Estruturação dos Pedidos Trabalhistas."
        ]
      },
      {
        nome: "Direito do Trabalho",
        assuntos: [
          "Direito do Trabalho: conceito, características, divisão, natureza, funções, autonomia.",
          "Fundamentos e formação histórica do Direito do Trabalho.",
          "Flexibilização e desregulamentação.",
          "Fontes formais e materiais do Direito do Trabalho. Conceito, classificação e hierarquia. Conflitos de normas e suas soluções.",
          "Hermenêutica: interpretação, integração e aplicação do Direito do Trabalho. Eficácia das normas trabalhistas no tempo e no espaço. Revogação. Irretroatividade. Direito adquirido.",
          "Princípios do Direito do Trabalho.",
          "Renúncia e transação no Direito do Trabalho.",
          "Relação de trabalho e relação de emprego. Estrutura da relação empregatícia. CTPS prazo para anotação da carteira profissional, anotações na CTPS e CTPS eletrônica.",
          "Relações de trabalho lato sensu: trabalho autônomo, eventual, temporário e avulso. Estágio. Cooperativas de mão-de-obra. Trabalho voluntário. Contratos de trabalho por equipe. Cláusulas de exclusividade e de não-concorrência.",
          "Empregado: conceito e requisitos. Altos empregados, trabalhadores intelectuais, exercentes de cargos de confiança e trabalhador hiperssuficiente. Os diretores e os sócios. Mãe social. Aprendizagem. Lei Geral do Desporto (Lei 9.615/1998) e Lei 14.193/2021 (Institui a Sociedade Anônima do Futebol); Direito do Trabalho Desportivo e Lei 13.155/2015. Bancários e outras categorias/empregados especiais previstos da CLT.",
          "Empregado doméstico: conceito, caracterização e direitos. Emenda Constitucional 72/13 e Lei Complementar 150/15.",
          "Empregador: conceito, caracterização. Os poderes do empregador no contrato de emprego: diretivo, regulamentar, fiscalizatório e disciplinar. Grupo econômico por subordinação e coordenação. Sucessão de empresas e de empregadores. Consórcio de empregadores. Responsabilização empresarial solidária e subsidiária.",
          "Trabalho rural: empregador, empregado e trabalhador rural. Normas de proteção ao trabalhador rural.",
          "Terceirização no Direito do Trabalho (pessoas jurídicas de direito público e privado). Limites e consequências jurídicas.",
          "Contrato de emprego: morfologia, conceito e classificação. Elementos essenciais, naturais e acidentais.",
          "Modalidades de contratos de emprego. Espécies de contratos a termo. Contrato de experiência, temporário, obra certa e artista profissional. Contratação de pessoa jurídica (Pejotização). Diferenças entre contratos de trabalho e locação de serviços, empreitada, representação comercial, mandato, sociedade e parceria (inclusive Lei 13.352/16). Pré-contratações: requisitos para configuração, efeitos, direitos decorrentes, hipótese de perdas e danos pré e pós-contratuais.",
          "Trabalho ilícito e trabalho proibido: conceitos, e diferenças. Efeitos da declaração de nulidade. Fraudes na Relação de Emprego.",
          "Trabalho infantil e trabalho do menor. Conceito e normas legais aplicáveis. Penalidades. Efeitos da contratação. Doutrina da proteção integral da criança e do adolescente.",
          "Efeitos conexos do contrato: direitos intelectuais, invenções do empregado, direitos autorais e propriedade intelectual; indenização por danos materiais; classificação dos danos extrapatrimoniais, critérios de avaliação e quantificação.",
          "Duração do trabalho. Fundamentos e objetivos. Jornada de trabalho. Trabalho extraordinário e trabalho noturno. Acordo de prorrogação e acordo de compensação de horas; ponto por exceção. Banco de horas. Tempo à disposição. Empregados excluídos do limite de jornada. Jornadas especiais CLT e legislação extravagante. Trabalho em turno ininterrupto de revezamento, em escala, em regime de tempo parcial e trabalho intermitente. Sobreaviso e prontidão. Trabalho em domicílio e teletrabalho.",
          "Repousos. Intervalos intrajornada e interjornada. Intervalos especiais. Repouso semanal remunerado e feriados. Férias conceito e regras. Abono pecuniário. Férias individuais e coletivas.",
          "Remuneração e salário: conceito e distinções. Gorjetas. Características e classificação do salário. Composição do salário. Modalidades de salário. Adicionais. Gratificação. Comissões. 13º salário - dinâmica e forma de pagamento. Parcelas não-salariais. Salário in natura e utilidades não salariais. Stock options.",
          "Formas e meios de pagamento e comprovação do salário. Proteção ao salário. Desconto salarial - espécies, condições e limites.",
          "Equiparação salarial - conceito e requisitos. Discriminação salarial e efeitos. Desvio de função e acúmulo de função. Distinção e consequências. Reenquadramento.",
          "Alteração do contrato de emprego. Alteração unilateral e bilateral. Transferência de local de trabalho. Remoção. Reversão. Promoção e rebaixamento. Alteração de horário de trabalho. Redução de remuneração.",
          "Acidente do trabalho: conceito, classificação, efeitos e espécies de danos indenizáveis. Benefícios previdenciários. Responsabilidade civil do empregador.",
          "Interrupção e suspensão do contrato de trabalho: conceito, caracterização, espécies e distinções.",
          "Cessação do contrato de emprego: hipóteses, causas e classificação. Resilição unilateral e bilateral (distrato), Resolução e Rescisão. Aposentadoria, morte, força maior, factum principis.",
          "Dispensas individual, plúrima e coletiva; Plano de Demissão Voluntária ou Incentivada. Obrigações decorrentes da cessação do contrato de emprego. Aviso prévio. Multa dos arts. 477 e 467 da CLT. Quitação anual das obrigações trabalhistas. Lei 7.238/84.",
          "Estabilidade e garantias provisórias de emprego: conceito, hipóteses legais e caracterização. Formas de estabilidade. Renúncia à estabilidade. Despedida de empregado estável. Readmissão e reintegração.",
          "O Fundo de Garantia do Tempo de Serviço. Conceito, dinâmica e hipóteses de saque.",
          "Prescrição total (extintiva), parcial (quinquenal), por ato único do empregador e decadência no Direito do Trabalho. Prescrição intercorrente.",
          "Segurança e higiene do trabalho. Periculosidade e insalubridade conceitos, diferenças, percentuais e bases de cálculo. EPI e EPC conceitos e diferenças. Cobrança do EPI e CA (Certificado de Aprovação).",
          "Direito Coletivo do Trabalho: definição, denominação, conteúdo e função. Os conflitos coletivos de trabalho e mecanismos para sua solução. Representação dos empregados nas empresas.",
          "Liberdade sindical. Organização sindical brasileira. Conceito de categoria. Categoria profissional diferenciada. Dissociação de categorias. Membros da categoria e sócios do sindicato.",
          "Entidades sindicais: conceito, natureza jurídica, estrutura, funções, requisitos de existência, atuação, prerrogativas e limitações. Garantias sindicais.",
          "Negociação coletiva e receitas sindicais.",
          "Instrumentos normativos negociados: acordo coletivo e convenção coletiva de trabalho. Cláusulas obrigacionais e cláusulas normativas. A prevalência do negociado sobre o legislado - regras. Direitos disponíveis e indisponíveis para negociação coletiva.",
          "Poder normativo da Justiça do Trabalho.",
          "Condutas antissindicais: espécies e consequências.",
          "A greve no direito brasileiro: dinâmica, critérios e responsabilidade.",
          "Direitos e interesses difusos, coletivos e individuais homogêneos na esfera trabalhista.",
          "Fiscalização e Multas aplicadas pelos órgãos da fiscalização do Trabalho.",
          "Leis 13.467/17 (reforma da CLT); 13.874/19 (declaração de direitos de liberdade econômica); 13.709/18 (Lei Geral de Proteção de Dados LGPD); 14.010/20 (Regime Jurídico Emergencial e Transitório das relações jurídicas de Direito Privado (RJET) no período da pandemia do coronavirus - Covid-19); 14.020/20 (Institui o Programa Emergencial de Manutenção do Emprego e da Renda); Lei 14.457/22 (Institui o Programa Emprega + Mulheres e altera a CLT); Lei 14.442/22 (Dispõe sobre o pagamento de auxílio-alimentação ao empregado e altera a Lei no 6.321, de 14 de abril de 1976, e a CLT). Lei nº 14.597/2023 (Lei Geral do Esporte). Alterações no Estatuto da OAB no tocante ao contrato do advogado empregado.",
          "Súmulas e Precedentes qualificados dos Tribunais Superiores.",
          "Lei nº 9.029, de 13 de abril de 1995 (proíbe a exigência de atestados de gravidez e esterilização, e outras práticas discriminatórias, para efeitos admissionais ou de permanência no emprego da relação jurídica de trabalho).",
          "Lei nº 7.418, de 16 de dezembro de 1985 (institui o vale-transporte).",
          "Teses Vinculantes do TST."
        ]
      },
      {
        nome: "Direito Processual do Trabalho",
        assuntos: [
          "Direito Processual do Trabalho. Princípios. Fontes. Autonomia. Interpretação. Integração. Eficácia.",
          "Organização da Justiça do Trabalho. Composição, funcionamento, jurisdição e competência de seus órgãos.",
          "O Ministério Público do Trabalho. Organização. Competência. Atribuições. Inquérito civil.",
          "Competência da Justiça do Trabalho: em razão da matéria, das pessoas, funcional e do lugar. Conflitos de Competência e órgão competente para sua decisão.",
          "Partes, procuradores, representação, substituição processual, litisconsórcio e intervenção de terceiros. Assistência Judiciária. Justiça Gratuita. Jus Postulandi. Mandato tácito.",
          "Atos, termos e prazos processuais. Despesas processuais. Custas e emolumentos. Comunicação dos atos processuais. Aplicação do Direito Processual Comum na esfera trabalhista. Instrução Normativa 39/16 do TST.",
          "Nulidades no processo do trabalho: espécies, extensão, princípios e arguição. Preclusão: conceito e espécies.",
          "Dissídio individual e dissídio coletivo. Dissídio individual: procedimentos comum, sumário (Lei 5.584/70) e sumaríssimo. Petição inicial: requisitos, emenda, aditamento, desistência e indeferimento. Pedido.",
          "Audiência. Arquivamento e revelia. Conciliação. Homologação de acordo extrajudicial. Resposta contestação, exceção e reconvenção.",
          "Provas: princípios, ônus e espécies. Documentos: oportunidade de juntada. Incidente de falsidade. Perícia: dinâmica e responsabilidade pelos honorários. Testemunhas: quantidade, contradita, compromisso, acareação, testemunha referida e multa. O informante. Razões finais.",
          "Sentença nos dissídios individuais. Honorários advocatícios. Da Responsabilidade por Dano Processual.",
          "Sistema recursal trabalhista. Princípios, procedimentos e efeitos dos recursos. Recurso ordinário, agravo de petição, agravo de instrumento, embargos de declaração, recurso de revista, recurso adesivo, recurso extraordinário em matéria trabalhista. Recurso de Embargos no TST (CLT, artigo 894). Reclamação Constitucional e Correição Parcial. Pressupostos intrínsecos e extrínsecos dos recursos. Juízos de admissibilidade e de mérito do recurso.",
          "Execução Trabalhista. Execução provisória e execução definitiva. Aplicação subsidiária da Lei de Execuções Fiscais. Execução de títulos judiciais e extrajudiciais. Execução contra a massa falida e a empresa em recuperação judicial.",
          "Liquidação da Sentença. Mandado de Citação. Penhora. Incidente de desconsideração da personalidade jurídica. Responsabilidade do sócio retirante. Garantia do juízo.",
          "Embargos à Execução. Exceção de pré-executividade. Impugnação à sentença de liquidação. Embargos de Terceiro. Fraude à execução.",
          "Arrematação, Adjudicação e Remição. Execução contra a Fazenda Pública: precatório e requisição de pequeno valor.",
          "Execução das contribuições previdenciárias.",
          "Inquérito para apuração de falta grave. Cabimento e prazo. Julgamento do inquérito. Natureza e efeitos da sentença.",
          "Procedimentos especiais: ação de consignação em pagamento, ação de prestação de contas, mandado de segurança, ação monitória, Habeas Corpus e Habeas Data. Ação de exibição de documentos. Produção antecipada de provas. Ação anulatória. Limites de atuação do Judiciário no exame de cláusula coletivas. Mediação, arbitragem e modos alternativos de solução de conflitos.",
          "Ação civil pública. Ação civil coletiva. Legitimados, condenação genérica e liquidação individual. Coisa julgada e litispendência.",
          "Dissídio Coletivo. Conceito. Classificação. Competência. Instauração: prazo, legitimação e procedimento. Sentença normativa. Efeitos e vigência. Extensão das decisões e revisão. Ação de Cumprimento.",
          "Ação rescisória no processo do trabalho. Cabimento. Competência. Fundamentos de admissibilidade. Juízo rescindente e juízo rescisório. Prazo para propositura. Início da contagem do prazo.",
          "Tutelas de urgência, evidência, antecedente e cautelar no Direito Processual do Trabalho.",
          "Súmulas e Precedentes qualificados dos Tribunais Superiores.",
          "Legislação extravagante.",
          "Processo Judicial eletrônico.",
          "Lei 13.467/17 (reforma da CLT) e Instrução Normativa 41/18 do TST.",
          "Leis 13.709/18 (Lei Geral de Proteção de Dados LGPD); 14.010/20 Regime Jurídico Emergencial e Transitório das relações jurídicas de Direito Privado (RJET) no período da pandemia do coronavírus Covid-19.",
          "Ação anulatória de atos de fiscalização do Ministério do Trabalho.",
          "Teses Vinculantes do TST."
        ]
      }
    ]
  },
  {
    id: 9,
    orgao: "OAB (Ordem dos Advogados do Brasil)",
    cargo: "Exame de Ordem Unificado - 2ª Fase (Direito Civil)",
    nivel: "Superior em Direito",
    dataProva: "2027-02-28",
    materias: [
      {
        nome: "Peça Prático-Profissional",
        assuntos: [
          "Petição Inicial, Contestação e Reconvenção.",
          "Recursos (Apelação, Agravo de Instrumento, Recurso Especial).",
          "Ações Especiais (Família, Possessórias, Execuções)."
        ]
      },
      {
        nome: "Direito Civil",
        assuntos: [
          "Direito Civil e Constituição da República Federativa do Brasil.",
          "Pessoa natural e Direitos da personalidade. Lei Geral de Proteção de Dados - LGPD (Lei 13.709/2018).",
          "Pessoa jurídica. Domicílio.",
          "Bens.",
          "Fatos, Atos e Negócios Jurídicos: formação, validade, eficácia e elementos. Atos Ilícitos.",
          "Prescrição e Decadência. Prova.",
          "Teoria Geral das Obrigações. Modalidades das Obrigações. Transmissão das Obrigações. Adimplemento e Extinção das Obrigações. Inadimplemento das Obrigações. Títulos de Crédito. Preferências e Privilégios Creditórios.",
          "Atos Unilaterais.",
          "Teoria do Contrato.",
          "Contratos em espécie.",
          "Teoria da Responsabilidade civil.",
          "Modalidades de Responsabilidade civil e reparação.",
          "Posse e Propriedade.",
          "Direitos Reais.",
          "Casamento, União Estável.",
          "Dissolução do Casamento e da União Estável.",
          "Parentesco. Monoparentalidade. Multiparentalidade.",
          "Legislação extravagante.",
          "Poder Familiar.",
          "Regimes de Bens e outros Direitos Patrimoniais nas relações familiares. Usufruto e Administração dos Bens de Filhos Menores. Tutela, Curatela e da Tomada de Decisão Apoiada.",
          "Alimentos.",
          "Sucessão em Geral. Sucessão legítima. Do inventário e Partilha.",
          "Sucessão testamentária e disposições de última vontade.",
          "Leis Civis Especiais.",
          "Direito do Consumidor, Lei 8.078/1990 - Código de Defesa do Consumidor.",
          "Súmulas e Precedentes qualificados dos Tribunais Superiores."
        ]
      },
      {
        nome: "Direito Processual Civil",
        assuntos: [
          "Teoria geral do processo. Normas processuais civis. Direitos processuais fundamentais. Disposições finais e transitórias do CPC/2015.",
          "Política de tratamento adequado de conflitos jurídicos. Negociação, mediação, conciliação. Equivalentes jurisdicionais. Arbitragem.",
          "Teoria dos fatos jurídicos processuais.",
          "Função jurisdicional.",
          "Cooperação internacional e nacional.",
          "Trilogia (ou Tripé) do Direito Processual: Jurisdição, Ação e Processo.",
          "Teoria da Ação.",
          "Pressupostos Processuais.",
          "Divisão da Jurisdição e Competência.",
          "Teoria e direito da ação.",
          "Pressupostos processuais.",
          "Competência.",
          "Sujeitos do processo.",
          "Deveres e responsabilidade por dano processual. Despesas processuais e honorários advocatícios. Gratuidade de justiça.",
          "Partes. Litisconsórcio. Intervenção de terceiros. Intervenções anômalas. Incidente de desconsideração da personalidade jurídica. Amicus Curiae.",
          "Juiz. Poderes, deveres e responsabilidade do juiz. Impedimentos e suspeição. Auxiliares da justiça.",
          "Funções Essenciais à Justiça.",
          "Atos processuais. Processo eletrônico. Negócios Processuais. Tempo e lugar dos atos processuais. Prazos. Comunicações. Citação. Cartas. Intimações.",
          "Nulidades.",
          "Preclusão.",
          "Cognição.",
          "Tutela Provisória. Tutela provisória contra a Fazenda Pública.",
          "Formação, suspensão do processo e extinção do processo.",
          "Alienação da coisa ou do direito litigioso.",
          "Modelos de organização processual. Processo e procedimento. Procedimento comum e especiais. Petição inicial. Requisitos. Pedido. Valor da causa. Improcedência liminar. Ampliação, redução e alteração da demanda. Audiência de conciliação ou de mediação. Teoria da exceção. Respostas do réu.",
          "Providências preliminares. Revelia. Fatos impeditivos, modificativos ou extintivos do direito do autor. Fatos supervenientes. Alegações do réu.",
          "Julgamento conforme o estado do processo. Extinção do processo. Julgamento antecipado do mérito, total e parcial. Saneamento e organização do processo.",
          "Provas. Teoria geral do direito probatório. Provas em espécie.",
          "Decisão judicial.",
          "Precedentes judiciais.",
          "Coisa julgada.",
          "Ordem dos processos nos Tribunais. Remessa necessária. Teoria geral dos recursos e recursos em espécie. Ações de competência originária dos Tribunais. Ação rescisória. Ação de nulidade/inexistência da sentença. Reclamação. Incidentes de competência originária dos Tribunais. Microssistema de julgamento de casos repetitivos. Incidente de resolução de demandas repetitivas. Incidente de assunção de competência. Incidente de arguição de inconstitucionalidade. Incidente de suspensão de eficácia de decisão judicial.",
          "Execução. Teoria geral da execução. Tutela jurisdicional executiva. Demanda executiva. Liquidação. Título executivo. Responsabilidade patrimonial. Fraudes na execução. Diversas espécies de execução. Defesas na execução. Penhora, depósito e avaliação. Expropriação e satisfação. Suspensão e extinção da execução.",
          "Procedimentos especiais do CPC. Procedimentos de jurisdição voluntária.",
          "Procedimentos especiais em legislação extravagante. Juizados Especiais, Cíveis, Federais e da Fazenda Pública. Mandado de segurança, Habeas corpus, Habeas data, Mandado de injunção, Ação popular e Ação civil pública. Lei 8.078/90. Estatuto da Criança e do Adolescente. Execução Fiscal. Locações e seus procedimentos especiais. Desapropriação. Alienação fiduciária em garantia. Ação de Alimentos. Ação de separação e de divórcio. Registros Públicos. Lei 14.382. Lei 11.340/2006. Estatuto da Igualdade Racial. Estatuto da Pessoa com Deficiência - Lei nº 13.146/2015. Lei do Direito de Resposta ou da Retificação do Ofendido. Estatuto do Idoso. Ações de usucapião especial.",
          "Processo coletivo. Microssistema processual coletivo. Situações jurídicas coletivas. Normas fundamentais. Aspectos procedimentais específicos. Processo estrutural. Coisa julgada. Liquidação e execução. Processo coletivo passivo.",
          "Súmulas e Precedentes qualificados dos Tribunais Superiores."
        ]
      }
    ]
  },
  {
    id: 10,
    orgao: "OAB (Ordem dos Advogados do Brasil)",
    cargo: "Exame de Ordem Unificado - 2ª Fase (Direito Constitucional)",
    nivel: "Superior em Direito",
    dataProva: "2027-02-28",
    materias: [
      {
        nome: "Peça Prático-Profissional",
        assuntos: [
          "Ações do Controle Concentrado (Ação Direta de Inconstitucionalidade, Ação Declaratória de Constitucionalidade, Arguição de Descumprimento de Preceito Fundamental).",
          "Remédios Constitucionais (Mandado de Segurança, Habeas Data, Mandado de Injunção, Ação Popular).",
          "Recursos (Recurso Extraordinário, Recurso Ordinário Constitucional)."
        ]
      },
      {
        nome: "Direito Constitucional",
        assuntos: [
          "Constituição: conceito, classificação e elementos.",
          "Aplicabilidade e eficácia das normas constitucionais.",
          "Histórico das Constituições Brasileiras.",
          "Neoconstitucionalismo.",
          "Do poder constituinte: originário, derivado e decorrente.",
          "Da interpretação do texto constitucional.",
          "Controle de Constitucionalidade: história, conceito, espécies, momentos de controle, sistemas de controle judicial. Ação Direita de Inconstitucionalidade. Ação Direta de Inconstitucionalidade por Omissão. Ação declaratória de constitucionalidade. Arguição de Descumprimento de Preceito Fundamental. O Processo de Julgamento da ADI, ADC e ADO (Lei Federal 9.868/99, com redação dada pela Lei Federal 12.063/09). O Processo de Julgamento da Arguição de Descumprimento de Preceito Fundamental (Lei Federal 9.882/99). Súmula Vinculante (Lei Federal 11.417/06). Representação de Inconstitucionalidade perante os Tribunais de Justiça.",
          "Preâmbulo Constitucional.",
          "Legislação extravagante.",
          "Dos Princípios Fundamentais.",
          "Dos Direitos e Garantias Fundamentais.",
          "Tutela Constitucional das Liberdades: Habeas Corpus. Habeas Data (Lei Federal 9.507/97). Mandado de Segurança Individual e Mandado de Segurança Coletivo (Lei Federal 12.016/09). Mandado de Injunção Individual e Coletivo (Lei Federal 13.300/16). Direito de Certidão. Acesso a Informação (Lei Federal 12.527/11). Direito de Petição. Ação Popular (Lei Federal 4.717/65). Ação Civil Pública.",
          "Direitos Sociais.",
          "Direito de Nacionalidade.",
          "Direitos Políticos.",
          "Divisão Espacial do Poder. Organização do Estado. União. Estados Federados. Municípios. Distrito Federal e Territórios.",
          "Da intervenção.",
          "Administração Pública.",
          "Organização dos Poderes. Poder Legislativo. Processo Legislativo. Poder Executivo. Poder Judiciário. Funções Essenciais à Justiça.",
          "Da Tributação e do Orçamento: Sistema Tributário Nacional.",
          "Sistema Orçamentário e Finanças Públicas.",
          "Defesa do Estado e das Instituições Democráticas.",
          "Ordem Econômica e Financeira. Princípios Gerais da Atividade Financeira.",
          "Ordem Social.",
          "Súmulas e Precedentes qualificados dos Tribunais Superiores.",
          "Ato das Disposições Constitucionais Transitórias.",
          "Ações de procedimento comum e especial.",
          "Petição inicial.",
          "Resposta do Réu: contestação, incluindo a reconvenção.",
          "Recursos. Recurso Ordinário. Recurso Extraordinário.",
          "Reclamação.",
          "Tutelas provisórias: de urgência, cautelar ou antecipada e de evidência."
        ]
      }
    ]
  },
  {
    id: 11,
    orgao: "OAB (Ordem dos Advogados do Brasil)",
    cargo: "Exame de Ordem Unificado - 2ª Fase (Direito Administrativo)",
    nivel: "Superior em Direito",
    dataProva: "2027-02-28",
    materias: [
      {
        nome: "Peça Prático-Profissional",
        assuntos: [
          "Mandado de Segurança e Ação Popular.",
          "Ação Civil Pública e Ação de Improbidade Administrativa.",
          "Ações Indenizatórias e Ações Anulatórias contra o Estado."
        ]
      },
      {
        nome: "Direito Administrativo",
        assuntos: [
          "Princípios, fontes e interpretação. Lei nº 13.655/2018 e suas disposições sobre segurança jurídica e eficiência na criação e na aplicação do direito público. Acesso à Informação (Lei 12.527/2011), tratamento de dados pelo Poder Público e sanções administrativas na Lei Geral de Proteção de Dados - LGPD (Lei 13.709/2018).",
          "Atividade e estrutura administrativa. Organização administrativa brasileira. Terceiro setor.",
          "Poderes administrativos: poderes e deveres do administrador público, uso e abuso do poder, vinculação e discricionariedade. Poder hierárquico. Poder disciplinar e processo administrativo disciplinar. Poder regulamentar. Poder de polícia.",
          "Atos administrativos: conceito, atributos, classificação, espécies, extinção.",
          "Licitações e contratos. Lei 8.666/93 e Lei 14.133/2021.",
          "Serviços públicos. Serviços delegados, convênios e consórcios. Agências Reguladoras. Alterações da Lei nº 13.848/2019. Parcerias público-privadas.",
          "Agentes públicos: espécies, regime jurídico, direitos, deveres e responsabilidades. Teto remuneratório.",
          "Domínio público: afetação e desafetação, regime jurídico, aquisição e alienação, utilização dos bens públicos pelos particulares.",
          "Intervenção estatal na propriedade: desapropriação, requisição, servidão administrativa, ocupação, tombamento.",
          "Intervenção estatal no domínio econômico: repressão ao abuso do poder econômico.",
          "Controle da Administração Pública: controle administrativo, controle legislativo, controle externo a cargo do Tribunal de Contas, controle judiciário. A Administração em juízo. Lei Anticorrupção (Lei n. 12.846/2013) e Lei de Responsabilidade das Estatais (Lei n. 13.303/2016): a introdução normativa de técnicas de compliance na gestão pública brasileira.",
          "Improbidade administrativa: Lei 8.429/92, com alterações da Lei 14.230/21.",
          "Lei de Abuso de Autoridade: Lei nº 13.869/2019.",
          "Responsabilidade civil do Estado: previsão, elementos, excludentes, direito de regresso.",
          "A prescrição no direito administrativo.",
          "Legislação extravagante.",
          "Súmulas e Precedentes qualificados dos Tribunais Superiores.",
          "Aplicabilidade das leis de processo administrativo: direito de petição, recursos administrativos, pareceres.",
          "Ações constitucionais: mandado de segurança (individual e coletivo), habeas data, habeas corpus, ação popular, ação civil pública.",
          "Ações de procedimento comum e procedimento especial. Petição inicial. Contestação e reconvenção. Provas. Recursos. Reclamação. Cumprimento de sentença e processo de execução. Embargos à Execução. Tutelas de urgência e tutela de evidência.",
          "Estatuto da Cidade."
        ]
      }
    ]
  },
  {
    id: 12,
    orgao: "OAB (Ordem dos Advogados do Brasil)",
    cargo: "Exame de Ordem Unificado - 2ª Fase (Direito Tributário)",
    nivel: "Superior em Direito",
    dataProva: "2027-02-28",
    materias: [
      {
        nome: "Peça Prático-Profissional",
        assuntos: [
          "Mandado de Segurança Tributário.",
          "Ação Anulatória de Débito Fiscal e Ação Declaratória.",
          "Ação de Repetição de Indébito.",
          "Embargos à Execução Fiscal e Exceção de Pré-Executividade."
        ]
      },
      {
        nome: "Direito Tributário e Processual Tributário",
        assuntos: [
          "Fontes do Direito Tributário. Constituição da República. Lei Complementar. Lei Ordinária. Tratados e Convenções internacionais. Decretos. Atos normativos administrativos. Decisões normativas. Práticas reiteradas. Convênios.",
          "Princípios tributários. Princípio da legalidade tributária. Princípio da anterioridade tributária (anual e nonagesimal). Princípio do non olet. Princípio da capacidade contributiva. Princípio da isonomia. Princípio da seletividade. Princípio da irretroatividade tributária. Princípio da vedação ao confisco. Princípio da não limitação ao tráfego de pessoas e bens e a ressalva do pedágio.",
          "Limitações ao poder de tributar.",
          "Vigência, aplicação, interpretação e integração da lei tributária.",
          "Tributo (definição e classificação). Impostos. Taxas. Contribuição de Melhoria. Contribuições especiais. Empréstimos Compulsórios.",
          "Competência Tributária.",
          "Benefícios fiscais. Imunidade. Imunidade geral e recíproca. Imunidade dos templos religiosos. Imunidade não autoaplicável de partidos políticos, sindicatos de trabalhadores e entidades educacionais e beneficentes de assistência social sem fins lucrativos. Imunidade de imprensa. Imunidade dos fonogramas e videofonogramas. Isenção. Anistia. Remissão. Outros benefícios fiscais.",
          "Distribuição das Receitas Tributárias.",
          "Responsabilidade Tributária. Responsabilidade e solidariedade. Responsabilidade dos sucessores. Responsabilidade de terceiros. Substituição Tributária. Responsabilidade por infrações. Denúncia espontânea. Multas tributárias.",
          "Obrigação Tributária. Fato Gerador e hipótese de incidência. Sujeição ativa e passiva. Solidariedade. Capacidade tributária. Domicílio tributário.",
          "Crédito Tributário. Constituição do crédito tributário (lançamento). Suspensão do crédito tributário. Extinção do crédito tributário. Prescrição e decadência. Exclusão do crédito tributário.",
          "Garantias e Privilégios do Crédito Tributário.",
          "Administração Tributária. Fiscalização. Dívida Ativa. Certidões Negativas. Protesto de CDA.",
          "Legislação extravagante.",
          "Súmulas e Precedentes qualificados dos Tribunais Superiores.",
          "Processo Administrativo Tributário. Estrutura do processo administrativo tributário. Contencioso administrativo. Processo de Consulta.",
          "Processo Judicial Tributário. Ação declaratória de inexistência de relação jurídico-tributária. Ação anulatória de débito fiscal. Mandado de segurança. Ação de repetição de indébito. Ação de consignação em pagamento. Ação de Execução Fiscal. Embargos à execução fiscal. Exceção de Pré-Executividade. Defesas em Medida Cautelar Fiscal. Recursos."
        ]
      }
    ]
  },
  {
    id: 13,
    orgao: "OAB (Ordem dos Advogados do Brasil)",
    cargo: "Exame de Ordem Unificado - 2ª Fase (Direito Empresarial)",
    nivel: "Superior em Direito",
    dataProva: "2027-02-28",
    materias: [
      {
        nome: "Peça Prático-Profissional",
        assuntos: [
          "Ações Societárias (Ação de Dissolução, Ação de Exclusão de Sócio).",
          "Falência e Recuperação Judicial (Pedidos e Impugnações).",
          "Ações Cambiais e Execuções de Títulos de Crédito."
        ]
      },
      {
        nome: "Direito Empresarial",
        assuntos: [
          "Do Direito de Empresa. Fontes do direito de empresa: os usos empresariais. Do conceito de Empresa. Do Empresário. Da caracterização e da inscrição do empresário. Da transformação do registro do empresário. Da capacidade e incapacidade. Do Empresário rural. Do Microempreendedor Individual, Do Pequeno Empresário, Da Microempresa e da Empresa de Pequeno Porte.",
          "Da Sociedade. Disposições gerais. Da sociedade não personificada. Da sociedade em comum. Da sociedade em conta de participação. Da sociedade personificada e a aquisição de sua personalidade. Desconsideração da personalidade jurídica da sociedade empresária. Da distinção entre sociedade empresária e não empresária e tipos de sociedades empresárias. Das sociedades de pessoas. Da sociedade simples. Da sociedade limitada. Da sociedade cooperativa. Da dissolução, liquidação e extinção da sociedade. Da transformação, da incorporação, da fusão e da cisão de sociedades. Da nacionalidade da sociedade e da sociedade dependente de autorização.",
          "Do Estabelecimento. Disposições gerais, natureza jurídica e elementos. Clientela e aviamento.",
          "Dos Institutos Complementares: Registro Empresarial e sua legislação. Nome empresarial. Da escrituração do empresário e da sociedade empresária. Dos Prepostos.",
          "Da Sociedade Anônima. Disposições preliminares da Lei nº 13.303/2016 - Lei das Estatais. Regime Societário e Função Social da Empresa Pública e Sociedade de Economia Mista (Lei nº 13.303/2016 e Decreto nº 8.945/2016).",
          "Dos Valores Mobiliários. Lei n. 6.385/76. Da Comissão de Valores Mobiliários.",
          "Da Recuperação Judicial, Extrajudicial e da Falência do Empresário e da Sociedade Empresária.",
          "Dos Contratos Empresariais. Lei nº 13.874/2019 (Declaração de Direitos de Liberdade Econômica).",
          "Dos Títulos de Crédito. Teoria Geral dos Títulos de Crédito. Títulos escriturais. Disposições do Código Civil. Títulos cambiais: letra de câmbio e nota promissória. Cheque e Duplicata (Lei nº 5.474/68 e Lei nº 13.775/2018). Títulos representativos de mercadorias. Títulos de financiamento e para o agronegócio. Protesto (Lei n 9.492/97).",
          "Do Sistema Financeiro Nacional. Lei n. 4.595/1964. Da Intervenção e Liquidação Extrajudicial de Instituições Financeiras.",
          "Da Propriedade Industrial. Das Patentes. Dos Desenhos Industriais. Das Marcas. Dos atos de concorrência desleal e seus efeitos civis.",
          "Defesa da Concorrência. Lei n. 12.529/2011. Sistema Brasileiro de Defesa da Concorrência. Infrações da Ordem Econômica. Controle de Concentrações.",
          "Responsabilidade das sociedades, controladores e administradores por atos lesivos à administração pública. Lei Anticorrupção (Lei n. 12.846/2013 e Decreto n. 11.129/2022).",
          "Arbitragem. Lei n. 9.307/1996.",
          "Mercado de capitais (Lei nº 4.728/1965).",
          "Alienação fiduciária (Decreto-Lei nº 911/1969 e Lei nº 9.514/1997).",
          "Lei do inquilinato. Locação não residencial e ações locatícias (Lei nº 8.245/1991).",
          "Representação comercial autônoma (Lei nº 4.886/1965).",
          "Súmulas e Precedentes qualificados dos Tribunais Superiores.",
          "Código de Processo Civil (Lei n.13.105/2015) - Parte Geral: Das Normas Processuais Civis. Da Função Jurisdicional. Dos Sujeitos do Processo. Dos Atos Processuais. Da Tutela Provisória. Da Formação, Suspensão e Extinção do Processo.",
          "Legislação extravagante.",
          "Código de Processo Civil (Lei n.13.105/2015) Parte Especial: Do Processo de Conhecimento e do Cumprimento de Sentença. Do Processo de Execução. Dos processos nos tribunais e dos meios de impugnação das decisões judiciais. Dos Procedimentos Especiais."
        ]
      }
    ]
  }

];

app.get('/', (req, res) => {
  res.send('API do Bizzu Concursos está online!');
});

app.get('/materias', (req, res) => {
  const nomesDasMaterias = new Set([
    "Matemática",
    "Inglês",
    "Estatística"
  ]);
  
  editais.forEach(edital => {
    edital.materias.forEach(materia => {
      nomesDasMaterias.add(materia.nome);
    });
  });

  const listaOrganizada = Array.from(nomesDasMaterias).sort();
  res.json(listaOrganizada);
});

app.get('/editais', (req, res) => {
  res.json(editais);
});

app.get('/editais/:id', (req, res) => {
  const idDoConcurso = parseInt(req.params.id);
  const editalEncontrado = editais.find(edital => edital.id === idDoConcurso);
  if (editalEncontrado) {
    res.json(editalEncontrado); 
  } else {
    res.status(404).json({ erro: 'Concurso não encontrado' });
  }
});

module.exports = app;

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
  });
}