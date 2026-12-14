// Texts of the legal pages (mentions légales, privacy policy). French is the reference version;
// English and Portuguese are courtesy translations.
//
// Everything that identifies the association lives in ORG. Fields marked TODO must be filled in
// before going live: the pages show "[À COMPLÉTER]" for them, so they are easy to spot.
const TODO = '[À COMPLÉTER]';

export const ORG = {
  name: 'FabriCS',
  // Associations in Moselle are registered under local law (loi de 1908), at the tribunal judiciaire.
  legalForm: "Association étudiante", // e.g. "Association de droit local inscrite au registre des associations du tribunal judiciaire de Metz"
  registration: "102 012 879 00015", // e.g. "Volume 123, folio 45" and/or SIRET
  address: "2 rue Édouard Branly, 57070 Metz", // registered office
  president: 'Sarah Weindling', // nom complet de la présidence de l’association (directrice ou directeur de la publication)
  siteManager: 'Felipe Fazio da Costa', // responsable du site
  privacyEmail: "fabrics@rezo-rm.fr", // mailbox that receives privacy requests, e.g. "rgpd@…"
  host: {
    name: "Rézo Metz-Rennes Fédérés", // company hosting the server
    address: "Avenue de la Boulais, 35510, Cesson-Sévigné",
    phone: "bureau@rezo-rm.fr", // téléphone de la Rezo, ex. "+33 3 87 00 00 00"
  },
  emailProvider: "Rézo Metz-Rennes Fédérés", // company that sends our emails (SMTP)
  updatedAt: '2026-12-10',
};

const o = ORG;

export const LEGAL = {
  fr: {
    notice: {
      title: 'Mentions légales',
      lead: 'Informations prévues par l’article 6 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l’économie numérique.',
      sections: [
        {
          h: 'Éditeur du site',
          p: [`${o.name}, ${o.legalForm}.`, `SIRET : ${o.registration}.`, `Siège : ${o.address}.`, `Contact : ${o.privacyEmail}.`],
        },
        { h: 'Direction de la publication', p: [`Présidence de l’association : ${o.president}.`, `Responsable du site : ${o.siteManager}.`] },
        { h: 'Hébergement', p: [`${o.host.name} — ${o.host.address} — ${o.host.phone}.`] },
        {
          h: 'Propriété intellectuelle',
          p: [
            'Les textes, images et logos de ce site appartiennent à leurs auteurs respectifs. Toute reproduction sans autorisation est interdite.',
            'Les fichiers que vous nous envoyez restent votre propriété ; nous ne les utilisons que pour traiter votre demande.',
          ],
        },
        { h: 'Données personnelles', p: ['Voir notre politique de confidentialité.'], privacyLink: true },
      ],
    },
    privacy: {
      title: 'Politique de confidentialité',
      lead: `Comment ${o.name} collecte et protège vos données personnelles, conformément au RGPD et à la loi Informatique et Libertés.`,
      sections: [
        {
          h: 'Responsable du traitement',
          p: [`${o.name}, ${o.address}. Pour toute question sur vos données : ${o.privacyEmail}.`],
        },
        {
          h: 'Données collectées et finalités',
          list: [
            'Formulaire « Rejoindre » : nom, e-mail, intention, message. Finalité : vous répondre. Base légale : notre intérêt légitime à répondre aux personnes qui nous écrivent (art. 6.1.f RGPD).',
            'Demande de fabrication : nom, e-mail, téléphone et structure (facultatifs), profil, cadre du projet, fichier de conception, notes, préférences techniques. Finalité : étudier la demande, établir un devis, réaliser et remettre la pièce, vous tenir informé par e-mail. Base légale : mesures précontractuelles et exécution du contrat (art. 6.1.b RGPD).',
            'Compte de l’équipe (espace admin) : e-mail et mot de passe chiffré. Finalité : sécuriser l’accès. Base légale : intérêt légitime.',
            'Journaux techniques : adresse IP, conservée au plus quelques jours, pour protéger le site contre les abus (limitation du nombre d’envois). Base légale : intérêt légitime.',
          ],
          p: ['Merci de ne pas indiquer de données sensibles (santé, opinions, etc.) dans les champs libres.'],
        },
        {
          h: 'Destinataires',
          p: [
            `Vos données ne sont accessibles qu’aux membres de l’équipe ${o.name} chargés de traiter les demandes. Elles ne sont ni vendues ni cédées.`,
            `Sous-traitants : ${o.host.name} (hébergement, données stockées en France/UE) et ${o.emailProvider} (envoi des e-mails).`,
            'Le paiement se fait sur HelloAsso, qui traite vos données de paiement en tant que responsable de traitement distinct ; pour pré-remplir le paiement, nous lui transmettons votre nom, votre e-mail, la référence de la demande et le montant du devis. Nous ne recevons jamais vos coordonnées bancaires : HelloAsso nous confirme seulement que le paiement a eu lieu.',
          ],
        },
        {
          h: 'Transferts hors de l’Union européenne',
          p: ['Aucun. Les polices de caractères et toutes les ressources du site sont servies depuis notre propre serveur.'],
        },
        {
          h: 'Durées de conservation',
          list: [
            'Messages du formulaire « Rejoindre » : 3 ans après leur réception.',
            'Demandes de fabrication : 3 ans après la clôture (livraison ou refus), puis anonymisation à des fins statistiques. Une demande sans activité pendant 1 an est considérée comme close.',
            'Fichiers de conception : 6 mois après la clôture de la demande.',
            'Lien de suivi : désactivé 6 mois après la clôture.',
            'Sauvegardes (chiffrées, conservées sur notre serveur en France) : 14 jours.',
          ],
        },
        {
          h: 'Vos droits',
          p: [
            `Vous disposez d’un droit d’accès, de rectification, d’effacement, de limitation, d’opposition et de portabilité. Écrivez-nous à ${o.privacyEmail} ; nous répondons sous un mois.`,
            'Si vous estimez que vos droits ne sont pas respectés, vous pouvez introduire une réclamation auprès de la CNIL (www.cnil.fr).',
          ],
        },
        {
          h: 'Cookies',
          p: [
            'Ce site n’utilise aucun cookie publicitaire ni outil de mesure d’audience. Il mémorise seulement votre langue dans votre navigateur et, pour l’équipe, la session de connexion à l’espace admin. Ces éléments sont strictement nécessaires et ne requièrent pas de consentement. La vérification anti-robot des formulaires est un petit calcul effectué par votre navigateur : elle n’utilise ni cookie ni service tiers.',
          ],
        },
        {
          h: 'Sécurité',
          p: [
            'Accès aux données réservé à l’équipe avec double authentification, consultations journalisées, fichiers stockés dans un espace privé et partagés uniquement par liens temporaires.',
          ],
        },
      ],
    },
    updated: 'Dernière mise à jour',
  },

  en: {
    notice: {
      title: 'Legal notice',
      lead: 'Information required by article 6 of French law no. 2004-575 of 21 June 2004 (LCEN).',
      sections: [
        {
          h: 'Publisher',
          p: [`${o.name}, ${o.legalForm}.`, `SIRET: ${o.registration}.`, `Registered office: ${o.address}.`, `Contact: ${o.privacyEmail}.`],
        },
        { h: 'Publication director', p: [`President of the association: ${o.president}.`, `Website manager: ${o.siteManager}.`] },
        { h: 'Hosting', p: [`${o.host.name} — ${o.host.address} — ${o.host.phone}.`] },
        {
          h: 'Intellectual property',
          p: [
            'Texts, images and logos on this site belong to their respective authors. Reproduction without permission is prohibited.',
            'The files you send us remain yours; we only use them to handle your request.',
          ],
        },
        { h: 'Personal data', p: ['See our privacy policy.'], privacyLink: true },
      ],
    },
    privacy: {
      title: 'Privacy policy',
      lead: `How ${o.name} collects and protects your personal data, in line with the GDPR and the French Data Protection Act. The French version prevails.`,
      sections: [
        { h: 'Data controller', p: [`${o.name}, ${o.address}. Questions about your data: ${o.privacyEmail}.`] },
        {
          h: 'Data collected and purposes',
          list: [
            '“Join us” form: name, email, intention, message. Purpose: replying to you. Legal basis: our legitimate interest in answering people who write to us (art. 6.1.f GDPR).',
            'Fabrication request: name, email, phone and organisation (optional), profile, project setting, design file, notes, technical preferences. Purpose: reviewing the request, quoting, making and handing over the part, keeping you updated by email. Legal basis: pre-contractual steps and performance of the contract (art. 6.1.b GDPR).',
            'Team accounts (admin area): email and hashed password. Purpose: securing access. Legal basis: legitimate interest.',
            'Technical logs: IP address, kept for a few days at most, to protect the site against abuse (rate limiting). Legal basis: legitimate interest.',
          ],
          p: ['Please do not include sensitive data (health, opinions, etc.) in free-text fields.'],
        },
        {
          h: 'Recipients',
          p: [
            `Your data is only accessible to the ${o.name} team members who handle requests. It is never sold or transferred.`,
            `Processors: ${o.host.name} (hosting, data stored in France/EU) and ${o.emailProvider} (sending emails).`,
            'Payments take place on HelloAsso, which processes your payment data as a separate controller; to pre-fill the payment we send it your name, e-mail, the request reference and the quote amount. We never receive your bank details: HelloAsso only confirms to us that the payment went through.',
          ],
        },
        { h: 'Transfers outside the European Union', p: ['None. Fonts and all site resources are served from our own server.'] },
        {
          h: 'Retention periods',
          list: [
            '“Join us” form messages: 3 years after they are received.',
            'Fabrication requests: 3 years after closure (delivery or refusal), then anonymised for statistics. A request with no activity for 1 year is considered closed.',
            'Design files: 6 months after the request is closed.',
            'Tracking link: disabled 6 months after closure.',
            'Backups (encrypted, kept on our server in France): 14 days.',
          ],
        },
        {
          h: 'Your rights',
          p: [
            `You have the right to access, rectify, erase, restrict, object to and port your data. Write to ${o.privacyEmail}; we reply within one month.`,
            'If you believe your rights are not respected, you can lodge a complaint with the CNIL (www.cnil.fr).',
          ],
        },
        {
          h: 'Cookies',
          p: [
            'This site uses no advertising cookies or analytics. It only stores your language in your browser and, for the team, the admin login session. Both are strictly necessary and need no consent. The anti-bot check on the forms is a small computation done by your browser: it uses no cookie and no third-party service.',
          ],
        },
        {
          h: 'Security',
          p: ['Data access restricted to the team with two-factor authentication, access logged, files kept in private storage and shared only through temporary links.'],
        },
      ],
    },
    updated: 'Last updated',
  },

  pt: {
    notice: {
      title: 'Aviso legal',
      lead: 'Informações exigidas pelo artigo 6 da lei francesa n.º 2004-575 de 21 de junho de 2004 (LCEN).',
      sections: [
        {
          h: 'Editor do site',
          p: [`${o.name}, ${o.legalForm}.`, `SIRET: ${o.registration}.`, `Sede: ${o.address}.`, `Contato: ${o.privacyEmail}.`],
        },
        { h: 'Direção de publicação', p: [`Presidência da associação: ${o.president}.`, `Responsável pelo site: ${o.siteManager}.`] },
        { h: 'Hospedagem', p: [`${o.host.name} — ${o.host.address} — ${o.host.phone}.`] },
        {
          h: 'Propriedade intelectual',
          p: [
            'Os textos, imagens e logotipos deste site pertencem aos seus respectivos autores. É proibida a reprodução sem autorização.',
            'Os arquivos que você nos envia continuam sendo seus; só os usamos para atender ao seu pedido.',
          ],
        },
        { h: 'Dados pessoais', p: ['Veja nossa política de privacidade.'], privacyLink: true },
      ],
    },
    privacy: {
      title: 'Política de privacidade',
      lead: `Como a ${o.name} coleta e protege seus dados pessoais, de acordo com o RGPD e a lei francesa Informatique et Libertés. A versão em francês prevalece.`,
      sections: [
        { h: 'Responsável pelo tratamento', p: [`${o.name}, ${o.address}. Dúvidas sobre seus dados: ${o.privacyEmail}.`] },
        {
          h: 'Dados coletados e finalidades',
          list: [
            'Formulário “Participar”: nome, e-mail, intenção, mensagem. Finalidade: responder a você. Base legal: nosso interesse legítimo em responder a quem nos escreve (art. 6.1.f RGPD).',
            'Pedido de fabricação: nome, e-mail, telefone e organização (opcionais), perfil, contexto do projeto, arquivo de projeto, observações, preferências técnicas. Finalidade: analisar o pedido, fazer o orçamento, produzir e entregar a peça, manter você informado por e-mail. Base legal: diligências pré-contratuais e execução do contrato (art. 6.1.b RGPD).',
            'Contas da equipe (área admin): e-mail e senha criptografada. Finalidade: proteger o acesso. Base legal: interesse legítimo.',
            'Registros técnicos: endereço IP, guardado por no máximo alguns dias, para proteger o site contra abusos (limite de envios). Base legal: interesse legítimo.',
          ],
          p: ['Por favor, não informe dados sensíveis (saúde, opiniões etc.) nos campos de texto livre.'],
        },
        {
          h: 'Destinatários',
          p: [
            `Seus dados só ficam acessíveis aos membros da equipe ${o.name} encarregados dos pedidos. Eles nunca são vendidos nem cedidos.`,
            `Subcontratantes: ${o.host.name} (hospedagem, dados armazenados na França/UE) e ${o.emailProvider} (envio de e-mails).`,
            'O pagamento é feito no HelloAsso, que trata seus dados de pagamento como responsável independente; para preencher o pagamento, enviamos a ele seu nome, seu e-mail, a referência do pedido e o valor do orçamento. Nunca recebemos seus dados bancários: o HelloAsso só nos confirma que o pagamento foi feito.',
          ],
        },
        { h: 'Transferências para fora da União Europeia', p: ['Nenhuma. As fontes e todos os recursos do site são servidos pelo nosso próprio servidor.'] },
        {
          h: 'Prazos de conservação',
          list: [
            'Mensagens do formulário “Participar”: 3 anos após o recebimento.',
            'Pedidos de fabricação: 3 anos após o encerramento (entrega ou recusa), depois anonimizados para estatísticas. Um pedido sem atividade por 1 ano é considerado encerrado.',
            'Arquivos de projeto: 6 meses após o encerramento do pedido.',
            'Link de acompanhamento: desativado 6 meses após o encerramento.',
            'Backups (criptografados, guardados no nosso servidor na França): 14 dias.',
          ],
        },
        {
          h: 'Seus direitos',
          p: [
            `Você tem direito de acesso, retificação, apagamento, limitação, oposição e portabilidade. Escreva para ${o.privacyEmail}; respondemos em até um mês.`,
            'Se considerar que seus direitos não foram respeitados, você pode apresentar uma reclamação à CNIL (www.cnil.fr).',
          ],
        },
        {
          h: 'Cookies',
          p: [
            'Este site não usa cookies publicitários nem ferramentas de medição de audiência. Ele só guarda seu idioma no navegador e, para a equipe, a sessão de login da área admin. Ambos são estritamente necessários e dispensam consentimento. A verificação anti-robô dos formulários é um pequeno cálculo feito pelo seu navegador: não usa cookie nem serviço de terceiros.',
          ],
        },
        {
          h: 'Segurança',
          p: ['Acesso aos dados restrito à equipe com autenticação em dois fatores, consultas registradas, arquivos guardados em espaço privado e compartilhados apenas por links temporários.'],
        },
      ],
    },
    updated: 'Última atualização',
  },
};
