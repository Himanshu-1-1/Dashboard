/* Find a resource: the matching engine (Hemang, Dec 4, 2026). Pure functions, no DOM, no network, shared by the
   page (window.CC_RES) and the Node tests (module.exports).

   Hemang's brief: type a role or skill ("network engineer") and get the people we could use for it, from the
   people Mack or Shruti are connected with on LinkedIn, leaving out ICP prospects and clients. No AI search: the
   matching is a fixed vocabulary of skills, each with the words that signal it in a job title, a company name or
   a capability-map note, so every result can say exactly why it was listed.

   Three pieces:
   - SKILLS: the vocabulary. Each skill belongs to one capability area of the Akhani LLC Capability Map (`cap`),
     so a search can widen from "Networking" to "IT Infrastructure & Network". `terms` are phrases matched on word
     boundaries, case-insensitive; `acr` are acronyms matched case-sensitively (IT, BA, PR …), because in lower case
     they collide with ordinary words.
   - classify(person): reads one person's title, company and any curated notes and returns their skills, each with
     where it was seen (title, company or curated), plus seniority and whether they are a recruiter, a student or
     retired. The page runs it once per person per build.
   - parseQuery / search / suggest: turn typed text into skills plus leftover words, rank people, and offer
     suggestions while typing. */
(function (root) {
  'use strict';

  /* cap names are the Capability Map's own (Service Sourcing tab), so the two stay comparable. */
  const SKILLS = [
    /* IT Infrastructure & Network */
    { key: 'networking', label: 'Networking', cap: 'IT Infrastructure & Network', role: 'Network engineer',
      terms: ['network engineer', 'network engineering', 'network administrator', 'network admin', 'network architect', 'network manager', 'network operations', 'network specialist', 'network technician', 'network analyst', 'networking', 'network infrastructure', 'cisco', 'ccna', 'ccnp', 'ccie', 'juniper', 'meraki', 'fortinet', 'palo alto', 'aruba', 'routing', 'switching', 'sd-wan', 'sdwan', 'wan', 'lan', 'wireless', 'wi-fi', 'wifi', 'structured cabling', 'cabling', 'low voltage', 'fiber optic', 'voip', 'unified communications', 'telecom', 'telecommunications'],
      acr: ['NOC', 'LAN', 'WAN'] },
    { key: 'sysadmin', label: 'Systems administration', cap: 'IT Infrastructure & Network', role: 'Systems administrator',
      terms: ['system administrator', 'systems administrator', 'system admin', 'systems admin', 'sysadmin', 'systems engineer', 'system engineer', 'infrastructure engineer', 'infrastructure architect', 'infrastructure manager', 'infrastructure', 'windows server', 'active directory', 'vmware', 'virtualization', 'citrix', 'linux administrator', 'linux engineer', 'storage engineer', 'backup', 'disaster recovery', 'data center', 'datacenter'] },
    { key: 'itsupport', label: 'IT support and help desk', cap: 'IT Infrastructure & Network', role: 'IT support technician',
      terms: ['help desk', 'helpdesk', 'service desk', 'desktop support', 'it support', 'technical support', 'tech support', 'it technician', 'field technician', 'field engineer', 'support engineer', 'support specialist', 'end user support', 'it specialist', 'it administrator', 'it analyst', 'it coordinator'] },
    { key: 'msp', label: 'Managed IT services (MSP)', cap: 'IT Infrastructure & Network', role: 'Managed IT provider',
      terms: ['managed services', 'managed service provider', 'managed it', 'msp', 'it services', 'it solutions', 'technology solutions', 'it consulting', 'it outsourcing', 'co-managed it', 'it managed services'],
      acr: ['MSP'] },
    { key: 'itlead', label: 'IT leadership (CIO, IT director)', cap: 'IT Infrastructure & Network', role: 'IT director or CIO',
      terms: ['chief information officer', 'it director', 'director of it', 'director, it', 'head of it', 'vp of it', 'vp it', 'vice president of it', 'it manager', 'manager of it', 'director of information technology', 'information technology director', 'information technology manager', 'it operations', 'director of technology'],
      acr: ['CIO'] },
    { key: 'm365', label: 'Microsoft 365 and Azure AD', cap: 'IT Infrastructure & Network', role: 'Microsoft 365 administrator',
      terms: ['microsoft 365', 'office 365', 'm365', 'o365', 'intune', 'exchange', 'sharepoint', 'entra', 'azure ad', 'microsoft teams'] },

    /* Security & Compliance */
    { key: 'cyber', label: 'Cybersecurity', cap: 'Security & Compliance', role: 'Security engineer',
      terms: ['cybersecurity', 'cyber security', 'cyber', 'information security', 'infosec', 'security engineer', 'security analyst', 'security architect', 'security consultant', 'security operations', 'security manager', 'security specialist', 'it security', 'network security', 'cloud security', 'application security', 'appsec', 'siem', 'threat', 'incident response', 'zero trust', 'identity and access', 'endpoint security', 'security'],
      acr: ['SOC', 'IAM'] },
    { key: 'pentest', label: 'Penetration testing (VAPT)', cap: 'Security & Compliance', role: 'Penetration tester',
      terms: ['penetration tester', 'penetration testing', 'pen tester', 'pentester', 'pentest', 'ethical hacker', 'ethical hacking', 'red team', 'vapt', 'offensive security', 'vulnerability assessment', 'bug bounty', 'oscp'] },
    { key: 'grc', label: 'Compliance and audit (SOC 2, ISO, HIPAA)', cap: 'Security & Compliance', role: 'Compliance consultant',
      terms: ['compliance', 'grc', 'governance, risk', 'governance risk', 'risk and compliance', 'soc 2', 'soc2', 'iso 27001', 'iso27001', 'hipaa', 'pci', 'pci dss', 'nist', 'cmmc', 'fedramp', 'it audit', 'it auditor', 'cyber risk', 'it risk', 'regulatory compliance', 'auditor'] },
    { key: 'ciso', label: 'Security leadership (CISO, vCISO)', cap: 'Security & Compliance', role: 'CISO or vCISO',
      terms: ['ciso', 'vciso', 'virtual ciso', 'fractional ciso', 'chief information security officer', 'chief security officer', 'head of security', 'director of security', 'vp of security'] },
    { key: 'privacy', label: 'Data privacy', cap: 'Security & Compliance', role: 'Privacy specialist',
      terms: ['data privacy', 'privacy', 'gdpr', 'ccpa', 'data protection officer'], acr: ['DPO'] },

    /* Cloud & DevOps */
    { key: 'cloud', label: 'Cloud (AWS, Azure, GCP)', cap: 'Cloud & DevOps', role: 'Cloud engineer',
      terms: ['cloud engineer', 'cloud architect', 'cloud consultant', 'cloud', 'aws', 'amazon web services', 'azure', 'gcp', 'google cloud', 'cloud migration', 'cloud infrastructure', 'solutions architect - aws'] },
    { key: 'devops', label: 'DevOps and SRE', cap: 'Cloud & DevOps', role: 'DevOps engineer',
      terms: ['devops', 'dev ops', 'devsecops', 'site reliability', 'sre', 'platform engineer', 'platform engineering', 'kubernetes', 'docker', 'terraform', 'ci/cd', 'cicd', 'release engineer', 'build engineer', 'infrastructure as code', 'mlops'],
      acr: ['SRE'] },

    /* Custom Software */
    { key: 'software', label: 'Software development', cap: 'Custom Software', role: 'Software developer',
      terms: ['forward deployed engineer', 'sde', 'swe', 'software development engineer', 'application developer', 'applications developer', 'programming', 'software engineer', 'software developer', 'software development', 'software engineering', 'developer', 'programmer', 'full stack', 'full-stack', 'fullstack', 'backend', 'back-end', 'back end', 'frontend', 'front-end', 'front end', 'web developer', 'application developer', 'applications developer', 'coder', 'sde', 'swe', 'engineering manager', 'software', 'custom software', 'app development', 'application development', 'software house', 'product engineering'] },
    { key: 'mobile', label: 'Mobile apps (iOS, Android, Flutter)', cap: 'Custom Software', role: 'Mobile developer',
      terms: ['mobile developer', 'mobile app', 'mobile apps', 'mobile application', 'mobile engineer', 'ios', 'android', 'flutter', 'react native', 'swift', 'kotlin', 'xamarin', 'app developer'] },
    { key: 'dotnet', label: '.NET and C#', cap: 'Custom Software', role: '.NET developer',
      terms: ['.net', 'dotnet', 'asp.net', 'c#', 'blazor', 'net core', '.net core'] },
    { key: 'java', label: 'Java', cap: 'Custom Software', role: 'Java developer', terms: ['java', 'spring boot', 'j2ee', 'jvm'] },
    { key: 'python', label: 'Python', cap: 'Custom Software', role: 'Python developer', terms: ['python', 'django', 'flask', 'fastapi'] },
    { key: 'js', label: 'JavaScript (React, Node, Angular)', cap: 'Custom Software', role: 'JavaScript developer',
      terms: ['javascript', 'typescript', 'react', 'reactjs', 'react.js', 'node', 'nodejs', 'node.js', 'angular', 'vue', 'vue.js', 'next.js', 'nextjs', 'mern', 'mean stack'] },
    { key: 'php', label: 'PHP and WordPress', cap: 'Custom Software', role: 'PHP or WordPress developer',
      terms: ['php', 'laravel', 'wordpress', 'drupal', 'magento', 'shopify developer'] },
    { key: 'golang', label: 'Go (Golang)', cap: 'Custom Software', role: 'Go developer', terms: ['golang', 'go developer', 'go engineer'] },
    { key: 'architect', label: 'Solution and software architecture', cap: 'Custom Software', role: 'Solution architect',
      terms: ['solution architect', 'solutions architect', 'software architect', 'technical architect', 'enterprise architect', 'application architect', 'principal engineer', 'staff engineer', 'architect'] },
    { key: 'cto', label: 'Technology leadership (CTO, VP Engineering)', cap: 'Tech Strategy & Advisory', role: 'CTO or engineering leader',
      terms: ['chief technology officer', 'cto', 'fractional cto', 'vp engineering', 'vp of engineering', 'vice president of engineering', 'vice president, engineering', 'head of engineering', 'director of engineering', 'engineering director', 'head of technology', 'chief technical officer', 'vp technology', 'vp of technology', 'chief digital officer', 'chief product and technology'],
      acr: ['CTO'] },

    /* QA & Test Automation */
    { key: 'qa', label: 'QA and test automation', cap: 'QA & Test Automation', role: 'QA engineer',
      terms: ['qa engineer', 'qa analyst', 'qa lead', 'qa manager', 'qa automation', 'quality assurance engineer', 'quality assurance analyst', 'software quality', 'software testing', 'test engineer', 'test automation', 'automation tester', 'automation engineer', 'tester', 'testing', 'sdet', 'selenium', 'cypress', 'playwright', 'performance testing', 'load testing', 'test lead', 'test manager', 'test architect', 'quality engineering'],
      acr: ['QA'] },

    /* Data & Analytics */
    { key: 'dataeng', label: 'Data engineering', cap: 'Data & Analytics', role: 'Data engineer',
      terms: ['data engineer', 'data engineering', 'data architect', 'data architecture', 'etl', 'elt', 'data pipeline', 'data warehouse', 'data warehousing', 'data lake', 'snowflake', 'databricks', 'big data', 'spark', 'hadoop', 'kafka', 'informatica', 'data integration', 'data platform', 'data modernization', 'dbt'] },
    { key: 'bi', label: 'BI and dashboards (Power BI, Tableau)', cap: 'Data & Analytics', role: 'BI developer',
      terms: ['business intelligence', 'power bi', 'powerbi', 'tableau', 'looker', 'qlik', 'bi developer', 'bi analyst', 'bi engineer', 'bi consultant', 'bi manager', 'data visualization', 'dashboards', 'reporting analyst', 'reporting', 'microstrategy', 'alteryx'],
      acr: ['BI'] },
    { key: 'analytics', label: 'Data analysis and analytics', cap: 'Data & Analytics', role: 'Data analyst',
      terms: ['data analyst', 'data analytics', 'analytics', 'data analysis', 'data and analytics', 'data & analytics', 'insights analyst', 'analytics manager', 'head of data', 'chief data officer', 'data strategy', 'data governance', 'data quality', 'master data', 'data management', 'data'],
      acr: ['CDO'] },
    { key: 'datasci', label: 'Data science and machine learning', cap: 'Data & Analytics', role: 'Data scientist',
      terms: ['data scientist', 'data science', 'machine learning', 'ml engineer', 'deep learning', 'statistician', 'quantitative analyst', 'predictive analytics', 'ai/ml', 'ml/ai'],
      acr: ['ML'] },
    { key: 'database', label: 'Databases (SQL, DBA)', cap: 'Data & Analytics', role: 'Database administrator',
      terms: ['database', 'database administrator', 'dba', 'sql', 'sql server', 'postgresql', 'postgres', 'mysql', 'mongodb', 'oracle dba', 'database developer', 'database engineer'] },

    /* Enterprise AI */
    { key: 'ai', label: 'AI, GenAI and agents', cap: 'Enterprise AI', role: 'AI engineer',
      terms: ['artificial intelligence', 'ai engineer', 'ai developer', 'ai architect', 'ai consultant', 'ai strategist', 'ai strategy', 'ai solutions', 'ai product', 'ai lead', 'head of ai', 'generative ai', 'genai', 'gen ai', 'llm', 'llms', 'agentic', 'ai agents', 'ai agent', 'conversational ai', 'chatbot', 'nlp', 'natural language processing', 'computer vision', 'prompt engineer', 'rag', 'copilot', 'openai', 'ai automation', 'ai transformation', 'ai-powered', 'ai powered', 'ai/ml', 'applied ai'],
      acr: ['AI', 'Ai', 'GenAI'] },

    /* ERP & CRM Platforms */
    { key: 'salesforce', label: 'Salesforce', cap: 'ERP & CRM Platforms', role: 'Salesforce consultant',
      terms: ['salesforce', 'sfdc', 'agentforce', 'salesforce cpq', 'service cloud', 'sales cloud', 'marketing cloud', 'pardot', 'mulesoft', 'tableau crm'] },
    { key: 'dynamics', label: 'Microsoft Dynamics and Power Platform', cap: 'ERP & CRM Platforms', role: 'Dynamics 365 consultant',
      terms: ['dynamics 365', 'dynamics crm', 'dynamics ax', 'dynamics nav', 'dynamics gp', 'microsoft dynamics', 'd365', 'business central', 'navision', 'power platform', 'power apps', 'powerapps', 'power automate', 'dataverse'] },
    { key: 'sap', label: 'SAP', cap: 'ERP & CRM Platforms', role: 'SAP consultant',
      terms: ['sap', 's/4hana', 's4hana', 's/4 hana', 'abap', 'successfactors', 'sap fico', 'sap mm', 'sap sd', 'sap basis', 'ariba', 'sap b1', 'sap business one'],
      acr: ['SAP'] },
    { key: 'oracle', label: 'Oracle and NetSuite', cap: 'ERP & CRM Platforms', role: 'NetSuite or Oracle consultant',
      terms: ['netsuite', 'oracle erp', 'oracle cloud', 'oracle fusion', 'oracle ebs', 'oracle financials', 'peoplesoft', 'jd edwards', 'jde', 'oracle'] },
    { key: 'odoo', label: 'Odoo', cap: 'ERP & CRM Platforms', role: 'Odoo consultant', terms: ['odoo', 'openerp'] },
    { key: 'zoho', label: 'Zoho', cap: 'ERP & CRM Platforms', role: 'Zoho consultant', terms: ['zoho', 'zoho crm', 'zoho one'] },
    { key: 'hubspot', label: 'HubSpot', cap: 'ERP & CRM Platforms', role: 'HubSpot consultant', terms: ['hubspot'] },
    { key: 'servicenow', label: 'ServiceNow and ITSM', cap: 'ERP & CRM Platforms', role: 'ServiceNow developer',
      terms: ['servicenow', 'service now', 'itsm', 'itil', 'jira service management', 'bmc remedy'] },
    { key: 'erp', label: 'ERP and CRM implementation', cap: 'ERP & CRM Platforms', role: 'ERP consultant',
      terms: ['erp', 'crm', 'epm', 'cpm', 'acumatica', 'sage intacct', 'sage x3', 'sage 100', 'sage', 'epicor', 'infor', 'syspro', 'ifs', 'erp consultant', 'erp implementation', 'functional consultant', 'erp manager', 'crm consultant', 'crm manager', 'crm administrator', 'anaplan', 'onestream', 'hyperion', 'adaptive insights', 'workday financials'],
      acr: ['ERP', 'CRM', 'EPM'] },
    { key: 'hcm', label: 'HCM and payroll systems (Workday, UKG, ADP)', cap: 'Integration & Automation', role: 'HCM or payroll systems consultant',
      terms: ['workday', 'ukg', 'kronos', 'ultipro', 'adp', 'isolved', 'paycom', 'paylocity', 'ceridian', 'dayforce', 'paychex', 'hris', 'hcm', 'payroll systems', 'human capital management', 'oracle hcm'] },

    /* Integration & Automation */
    { key: 'integration', label: 'Systems integration and APIs', cap: 'Integration & Automation', role: 'Integration engineer',
      terms: ['integration', 'integrations', 'integration engineer', 'integration developer', 'integration architect', 'api', 'apis', 'middleware', 'mulesoft', 'boomi', 'dell boomi', 'edi', 'ipaas', 'celigo', 'workato', 'zapier', 'make.com', 'tibco', 'biztalk', 'data migration'],
      acr: ['API', 'EDI'] },
    { key: 'rpa', label: 'Workflow and process automation (RPA)', cap: 'Integration & Automation', role: 'Automation developer',
      terms: ['rpa', 'robotic process automation', 'uipath', 'automation anywhere', 'blue prism', 'process automation', 'workflow automation', 'business process automation', 'intelligent automation', 'hyperautomation', 'automation', 'no-code', 'low-code', 'low code', 'no code'] },

    /* Tech Strategy & Advisory */
    { key: 'strategy', label: 'Technology strategy and digital transformation', cap: 'Tech Strategy & Advisory', role: 'Technology strategy consultant',
      terms: ['digital transformation', 'technology strategy', 'it strategy', 'technology consultant', 'technology consulting', 'technology advisor', 'technology advisory', 'technology leader', 'transformation', 'innovation', 'enterprise transformation', 'strategy consultant', 'management consultant', 'management consulting', 'strategic advisor', 'advisory', 'technology executive', 'digital strategy'] },

    /* Program & Project Management */
    { key: 'pm', label: 'Project and program management (PMO)', cap: 'Program & Project Management', role: 'Project manager',
      terms: ['project coordinator', 'program coordinator', 'project specialist', 'project analyst', 'projects', 'project lead', 'project manager', 'project management', 'program manager', 'program management', 'programme manager', 'pmo', 'pmp', 'portfolio manager', 'delivery manager', 'delivery lead', 'delivery head', 'head of delivery', 'implementation manager', 'implementation lead', 'implementation consultant', 'technical project manager', 'it project manager', 'project lead', 'project director', 'program director', 'engagement manager'],
      acr: ['PMO', 'PMP', 'TPM'] },
    { key: 'agile', label: 'Agile and Scrum', cap: 'Program & Project Management', role: 'Scrum master or agile coach',
      terms: ['scrum master', 'agile coach', 'agile', 'scrum', 'safe', 'release train engineer', 'kanban', 'product owner', 'agile delivery', 'agile transformation'],
      acr: ['RTE', 'SAFe'] },
    { key: 'ba', label: 'Business analysis and requirements', cap: 'Program & Project Management', role: 'Business analyst',
      terms: ['business analyst', 'business analysis', 'systems analyst', 'system analyst', 'requirements', 'business systems analyst', 'functional analyst', 'process analyst', 'iiba', 'cbap'],
      acr: ['BA', 'BSA'] },
    { key: 'product', label: 'Product management', cap: 'Program & Project Management', role: 'Product manager',
      terms: ['product analyst', 'product specialist', 'product consultant', 'product development', 'product strategy', 'product marketing', 'product manager', 'product management', 'product owner', 'head of product', 'director of product', 'vp of product', 'vp product', 'chief product officer', 'product lead', 'product leader', 'group product manager', 'product strategy'],
      acr: ['CPO'] },

    /* Lean, Process & Fractional Leadership */
    { key: 'lean', label: 'Lean, Six Sigma and process improvement', cap: 'Lean, Process & Fractional Leadership', role: 'Lean Six Sigma consultant',
      terms: ['lean', 'six sigma', 'lean six sigma', 'kaizen', 'continuous improvement', 'process improvement', 'operational excellence', 'operations excellence', 'black belt', 'green belt', 'value stream', 'business process', 'process excellence', 'process engineer', 'industrial engineer', 'industrial engineering', 'labor standards', 'tpm', 'toc', 'theory of constraints'] },
    { key: 'fractional', label: 'Fractional and interim executives', cap: 'Lean, Process & Fractional Leadership', role: 'Fractional executive',
      terms: ['fractional', 'interim', 'fractional coo', 'fractional cfo', 'fractional cto', 'fractional cmo', 'fractional ciso', 'part-time cfo', 'outsourced cfo', 'interim cio', 'interim ceo'] },
    { key: 'ops', label: 'Operations leadership (COO)', cap: 'Lean, Process & Fractional Leadership', role: 'Operations leader',
      terms: ['chief operating officer', 'coo', 'operations manager', 'operations director', 'director of operations', 'head of operations', 'vp of operations', 'vp operations', 'vice president of operations', 'vice president, operations', 'general manager', 'operations leader', 'business operations', 'operations'],
      acr: ['COO'] },
    { key: 'coach', label: 'Business coaching (EOS, Vistage)', cap: 'Lean, Process & Fractional Leadership', role: 'Business coach',
      terms: ['business coach', 'executive coach', 'leadership coach', 'eos implementer', 'eos', 'vistage', 'c12', 'scaling up', 'business advisor', 'growth coach', 'coach', 'coaching', 'mentor', 'chair'] },
    { key: 'change', label: 'Change management and adoption', cap: 'Lean, Process & Fractional Leadership', role: 'Change management consultant',
      terms: ['change management', 'organizational change', 'organizational development', 'organisational development', 'change manager', 'adoption', 'prosci', 'culture', 'organizational effectiveness'] },

    /* Design & UX */
    { key: 'ux', label: 'UX and UI design', cap: 'Design & UX', role: 'UX/UI designer',
      terms: ['ux', 'ui', 'ui/ux', 'ux/ui', 'user experience', 'user interface', 'product designer', 'interaction designer', 'ux designer', 'ui designer', 'ux researcher', 'user research', 'figma', 'design systems', 'service design', 'experience design', 'design thinking'],
      acr: ['UX', 'UI'] },
    { key: 'graphic', label: 'Graphic and visual design', cap: 'Design & UX', role: 'Graphic designer',
      terms: ['graphic designer', 'graphic design', 'visual designer', 'visual design', 'creative director', 'art director', 'illustrator', 'designer', 'brand designer', 'motion designer', 'motion graphics', 'animator', 'animation', '3d artist', 'creative'] },
    { key: 'webdesign', label: 'Web design and websites', cap: 'Design & UX', role: 'Web designer',
      terms: ['web designer', 'web design', 'website', 'websites', 'webflow', 'wix', 'squarespace', 'web development agency', 'digital agency'] },

    /* Marketing & Content */
    { key: 'marketing', label: 'Marketing and demand generation', cap: 'Marketing & Content', role: 'Marketing manager',
      terms: ['marketing', 'digital marketing', 'growth marketing', 'demand generation', 'demand gen', 'marketing manager', 'marketing director', 'head of marketing', 'chief marketing officer', 'cmo', 'fractional cmo', 'product marketing', 'marketing operations', 'marketing automation', 'go-to-market', 'abm', 'account-based marketing', 'email marketing', 'marketing agency'],
      acr: ['CMO'] },
    { key: 'seo', label: 'SEO, SEM and paid media', cap: 'Marketing & Content', role: 'SEO or paid media specialist',
      terms: ['seo', 'sem', 'ppc', 'google ads', 'paid media', 'paid search', 'paid social', 'performance marketing', 'search engine optimization', 'search engine marketing', 'media buyer', 'ad operations'] },
    { key: 'content', label: 'Content, copy and communications', cap: 'Marketing & Content', role: 'Content writer',
      terms: ['content', 'content writer', 'content strategist', 'content marketing', 'copywriter', 'copywriting', 'writer', 'technical writer', 'editor', 'communications', 'corporate communications', 'public relations', 'journalist', 'blogger', 'storyteller', 'speechwriter', 'ghostwriter', 'author'],
      acr: ['PR'] },
    { key: 'social', label: 'Social media and community', cap: 'Marketing & Content', role: 'Social media manager',
      terms: ['social media', 'community manager', 'community management', 'influencer', 'linkedin specialist', 'linkedin strategist', 'personal branding', 'content creator', 'creator'] },
    { key: 'video', label: 'Video and film production', cap: 'Marketing & Content', role: 'Video producer',
      terms: ['video', 'videographer', 'video editor', 'video production', 'filmmaker', 'film', 'cinematographer', 'producer', 'post-production', 'post production', 'documentary', 'youtube', 'motion picture', 'director of photography', 'screenwriter', 'film director', 'commercials'] },
    { key: 'brand', label: 'Branding and positioning', cap: 'Marketing & Content', role: 'Brand strategist',
      terms: ['brand', 'branding', 'brand strategist', 'brand strategy', 'brand manager', 'positioning', 'messaging', 'brand identity'] },
    { key: 'events', label: 'Events', cap: 'Marketing & Content', role: 'Event manager',
      terms: ['event', 'events', 'event manager', 'event planner', 'event management', 'conference', 'trade show'] },

    /* Sales & Business Development */
    { key: 'sales', label: 'Sales and business development', cap: 'Sales & Business Development', role: 'Sales or business development lead',
      terms: ['sales', 'business development', 'account executive', 'account manager', 'sales manager', 'sales director', 'head of sales', 'vp of sales', 'vp sales', 'chief revenue officer', 'cro', 'revenue', 'gtm', 'bdr', 'sdr', 'sales development', 'business developer', 'enterprise sales', 'inside sales', 'new business', 'commercial director', 'sales executive', 'sales consultant', 'sales engineer', 'presales', 'pre-sales', 'solutions consultant', 'client partner'],
      acr: ['BDR', 'SDR', 'CRO', 'AE'] },
    { key: 'leadgen', label: 'Lead generation and appointment setting', cap: 'Sales & Business Development', role: 'Lead generation specialist',
      terms: ['lead generation', 'lead gen', 'appointment setting', 'appointment setter', 'outbound', 'cold calling', 'outreach', 'prospecting', 'pipeline generation', 'demand generation'] },
    { key: 'partner', label: 'Partnerships and channel', cap: 'Sales & Business Development', role: 'Partnerships manager',
      terms: ['partnerships', 'partnership', 'channel', 'alliances', 'alliance', 'channel partner', 'partner manager', 'partner development', 'strategic partnerships', 'ecosystem', 'reseller', 'referral partner', 'affiliate'] },
    { key: 'salescoach', label: 'Sales coaching and enablement', cap: 'Sales & Business Development', role: 'Sales coach',
      terms: ['sales coach', 'sales coaching', 'sales trainer', 'sales training', 'sales enablement', 'enablement', 'revenue operations', 'revops', 'sales operations'] },
    { key: 'cs', label: 'Customer success and account management', cap: 'Sales & Business Development', role: 'Customer success manager',
      terms: ['client engagement', 'client experience', 'customer engagement', 'account development', 'strategic accounts', 'national accounts', 'customer success', 'client success', 'customer experience', 'client services', 'client relationship', 'relationship manager', 'customer service', 'account management', 'key account'],
      acr: ['CSM', 'CX'] },

    /* Recruiting & Staffing */
    { key: 'recruit', label: 'Recruiting and talent acquisition', cap: 'Recruiting & Staffing', role: 'Recruiter',
      terms: ['recruiter', 'recruiting', 'recruitment', 'talent acquisition', 'talent sourcer', 'sourcer', 'sourcing specialist', 'headhunter', 'executive search', 'talent partner', 'hiring', 'talent advisor', 'talent scout', 'staffing', 'staffing specialist', 'placement', 'rpo'],
      acr: ['TA'] },
    { key: 'itstaff', label: 'IT staffing and bench sales', cap: 'Recruiting & Staffing', role: 'IT staffing specialist',
      terms: ['technical recruiter', 'it recruiter', 'tech recruiter', 'technology recruiter', 'it staffing', 'technical staffing', 'bench sales', 'us it staffing', 'us it recruiter', 'c2c', 'corp to corp', 'w2', 'staff augmentation', 'contract staffing', 'resource manager', 'talent supply'] },
    { key: 'hr', label: 'HR and people operations', cap: 'Recruiting & Staffing', role: 'HR manager',
      terms: ['total rewards', 'compensation', 'benefits', 'employee relations', 'workforce', 'workforce management', 'people partner', 'employee experience', 'hr generalist', 'human resources', 'hr', 'hrbp', 'hr business partner', 'people operations', 'people and culture', 'people & culture', 'chief people officer', 'chro', 'hr manager', 'hr director', 'head of hr', 'talent management', 'employee experience', 'compensation', 'benefits', 'payroll'],
      acr: ['HR', 'HRBP', 'CHRO'] },
    { key: 'training', label: 'Training and learning', cap: 'Recruiting & Staffing', role: 'Trainer',
      terms: ['trainer', 'training', 'learning and development', 'learning & development', 'instructional designer', 'corporate trainer', 'facilitator', 'instructor', 'l&d', 'educator', 'teacher', 'professor', 'lecturer', 'faculty'] },

    /* Accounting, Tax & Finance */
    { key: 'accounting', label: 'Accounting and bookkeeping', cap: 'Accounting, Tax & Finance', role: 'Accountant',
      terms: ['accountant', 'accounting', 'bookkeeper', 'bookkeeping', 'boekhouder', 'controller', 'accounts payable', 'accounts receivable', 'quickbooks', 'xero', 'general ledger', 'reconciliation', 'audit', 'auditor', 'chartered accountant', 'cpa', 'acca', 'accounts executive'],
      acr: ['CPA', 'CA', 'ACCA'] },
    { key: 'tax', label: 'Tax', cap: 'Accounting, Tax & Finance', role: 'Tax specialist',
      terms: ['tax', 'taxation', 'sales tax', 'indirect tax', 'enrolled agent', 'tax advisor', 'tax consultant', 'tax manager', 'avalara', 'vertex', 'transfer pricing'] },
    { key: 'finance', label: 'Finance and FP&A (CFO)', cap: 'Accounting, Tax & Finance', role: 'Finance lead or CFO',
      terms: ['investor relations', 'treasury', 'treasurer', 'financial strategist', 'financial analyst', 'controllership', 'chief financial officer', 'cfo', 'fractional cfo', 'finance manager', 'finance director', 'director of finance', 'head of finance', 'vp finance', 'vp of finance', 'fp&a', 'financial planning', 'financial analyst', 'treasury', 'corporate finance', 'finance', 'financial controller', 'cost accountant'],
      acr: ['CFO'] },

    /* Domains */
    { key: 'health', label: 'Healthcare', cap: 'Healthcare Domain', role: 'Healthcare specialist',
      terms: ['revenue cycle', 'rcm', 'medical billing', 'medical coding', 'dentist', 'dental', 'therapist', 'pharmacist', 'behavioral health', 'mental health', 'telehealth', 'healthstream', 'press ganey', 'care management', 'home health', 'healthcare', 'health care', 'health', 'clinical', 'medical', 'hospital', 'nurse', 'nursing', 'physician', 'doctor', 'pharma', 'pharmaceutical', 'pharmacy', 'patient', 'ehr', 'emr', 'epic', 'cerner', 'meditech', 'health it', 'healthtech', 'life sciences', 'biotech', 'dental', 'behavioral health', 'therapist', 'revenue cycle', 'medical billing', 'payer', 'provider', 'telehealth'] },
    { key: 'fs', label: 'Banking, insurance and financial services', cap: 'Insurance & Financial Services Domain', role: 'Financial services specialist',
      terms: ['insurance', 'underwriting', 'underwriter', 'actuary', 'actuarial', 'claims', 'banking', 'bank', 'banker', 'lending', 'loan', 'mortgage', 'credit', 'wealth management', 'financial advisor', 'financial planner', 'investment', 'investments', 'asset management', 'private equity', 'venture capital', 'fintech', 'payments', 'capital markets', 'broker', 'brokerage'] },
    { key: 'mfg', label: 'Manufacturing', cap: 'Manufacturing Domain', role: 'Manufacturing specialist',
      terms: ['manufacturing', 'plant manager', 'plant', 'production manager', 'production', 'factory', 'industrial', 'mes', 'quality manager', 'quality engineer', 'quality control', 'manufacturing engineer', 'mechanical engineer', 'cnc', 'machining', 'fabrication', 'assembly'] },
    { key: 'logistics', label: 'Logistics and supply chain', cap: 'Logistics Domain', role: 'Logistics or supply chain specialist',
      terms: ['logistics', 'supply chain', 'warehouse', 'warehousing', 'distribution', 'transportation', 'freight', 'shipping', 'courier', 'delivery', 'fleet', '3pl', 'inventory', 'fulfillment', 'last mile', 'trucking', 'import', 'export', 'customs'] },
    { key: 'legal', label: 'Legal and contracts', cap: 'Legal', role: 'Lawyer or contracts specialist',
      terms: ['attorney', 'lawyer', 'legal counsel', 'general counsel', 'counsel', 'legal', 'paralegal', 'law firm', 'contracts manager', 'contract manager', 'intellectual property', 'patent', 'litigation', 'corporate law', 'solicitor', 'advocate'] },
    { key: 'realestate', label: 'Real estate and construction', cap: null, role: 'Real estate or construction specialist',
      terms: ['real estate', 'realtor', 'realty', 'property management', 'property manager', 'commercial real estate', 'construction', 'general contractor', 'architecture firm', 'facilities', 'facility manager'] },

    /* ---- Added Dec 4, 2026 (Hemang: "categorized more, wider options of skills, nothing left out"). Built from a
       gap report of the titles and company names of the 2,810 connections the first vocabulary could not place. A
       skill with `parent` is narrower than that skill, and a search for the parent finds it too ("cloud" finds an
       AWS engineer). ---- */
    { key: 'aws', label: 'AWS', cap: 'Cloud & DevOps', parent: 'cloud', role: 'AWS engineer',
      terms: ['aws', 'amazon web services', 'aws certified', 'ec2', 'lambda', 'cloudformation'] },
    { key: 'azure', label: 'Microsoft Azure', cap: 'Cloud & DevOps', parent: 'cloud', role: 'Azure engineer',
      terms: ['azure', 'microsoft azure', 'azure devops', 'azure architect', 'azure engineer'] },
    { key: 'gcp', label: 'Google Cloud', cap: 'Cloud & DevOps', parent: 'cloud', role: 'Google Cloud engineer',
      terms: ['gcp', 'google cloud', 'google cloud platform', 'bigquery'] },
    { key: 'itconsult', label: 'IT consulting and general IT', cap: 'IT Infrastructure & Network', role: 'IT consultant',
      terms: ['it consultant', 'it consulting', 'information technology', 'it professional', 'technology specialist', 'technologist', 'technical consultant', 'it project', 'it manager', 'systems specialist'],
      acr: ['IT'] },
    { key: 'iam', label: 'Identity and access management', cap: 'Security & Compliance', parent: 'cyber', role: 'IAM engineer',
      terms: ['identity and access management', 'identity management', 'access management', 'okta', 'sailpoint', 'cyberark', 'ping identity', 'single sign-on', 'sso', 'privileged access'] },
    { key: 'secops', label: 'Security operations (SOC, SIEM)', cap: 'Security & Compliance', parent: 'cyber', role: 'SOC analyst',
      terms: ['soc analyst', 'security operations center', 'siem', 'splunk', 'sentinel', 'qradar', 'threat hunting', 'threat intelligence', 'mdr', 'xdr', 'edr', 'crowdstrike'] },
    { key: 'risk', label: 'Risk management and business continuity', cap: 'Security & Compliance', role: 'Risk manager',
      terms: ['risk management', 'risk manager', 'enterprise risk', 'operational risk', 'risk advisor', 'risk analyst', 'business continuity', 'resilience', 'crisis management', 'internal control', 'internal controls', 'sox'] },
    { key: 'fabric', label: 'Microsoft data platform (Fabric, Synapse, ADF)', cap: 'Data & Analytics', parent: 'dataeng', role: 'Microsoft data engineer',
      terms: ['microsoft fabric', 'synapse', 'azure data factory', 'data factory', 'adf', 'ssis', 'ssrs', 'ssas'] },
    { key: 'excel', label: 'Excel, VBA and spreadsheet models', cap: 'Data & Analytics', role: 'Excel or VBA specialist',
      terms: ['excel', 'advanced excel', 'vba', 'macros', 'spreadsheet', 'spreadsheets', 'financial model', 'financial modeling', 'financial modelling', 'google sheets'] },
    { key: 'embedded', label: 'Embedded systems and IoT', cap: 'Custom Software', role: 'Embedded or IoT engineer',
      terms: ['embedded', 'firmware', 'iot', 'internet of things', 'microcontroller', 'fpga', 'rtos', 'embedded software', 'hardware engineer', 'electronics engineer'] },
    { key: 'gaming', label: 'Games and interactive', cap: 'Custom Software', role: 'Game developer',
      terms: ['game developer', 'game designer', 'game design', 'gaming', 'unity', 'unreal engine', 'unreal', 'esports'] },
    { key: 'web3', label: 'Blockchain and Web3', cap: 'Custom Software', role: 'Blockchain developer',
      terms: ['blockchain', 'web3', 'web 3', 'crypto', 'cryptocurrency', 'smart contract', 'smart contracts', 'solidity', 'defi', 'nft', 'nfts', 'ethereum', 'bitcoin'] },
    { key: 'xr', label: 'AR, VR and spatial', cap: 'Custom Software', role: 'AR/VR developer',
      terms: ['augmented reality', 'virtual reality', 'mixed reality', 'ar/vr', 'vr/ar', 'xr', 'metaverse', 'spatial computing'] },
    { key: 'ecommerce', label: 'E-commerce and marketplaces', cap: 'Custom Software', role: 'E-commerce specialist',
      terms: ['e-commerce', 'ecommerce', 'e commerce', 'shopify', 'amazon seller', 'amazon fba', 'marketplace', 'online store', 'd2c', 'dtc', 'direct to consumer', 'bigcommerce', 'woocommerce'] },
    { key: 'presales', label: 'Pre-sales and solution engineering', cap: 'Sales & Business Development', role: 'Sales or solutions engineer',
      terms: ['sales engineer', 'solutions engineer', 'solution engineer', 'solutions consultant', 'solution consultant', 'presales', 'pre-sales', 'pre sales', 'technical sales', 'forward deployed', 'field engineer', 'customer engineer', 'value engineer', 'solutions advisor'] },
    { key: 'implement', label: 'Implementation and onboarding', cap: 'Program & Project Management', role: 'Implementation consultant',
      terms: ['implementation specialist', 'implementation consultant', 'implementation manager', 'implementation lead', 'implementation', 'onboarding specialist', 'onboarding manager', 'client onboarding', 'customer onboarding', 'professional services', 'deployment', 'go-live', 'rollout'] },
    { key: 'atlassian', label: 'Jira, Confluence and Atlassian', cap: 'Program & Project Management', role: 'Jira administrator',
      terms: ['jira', 'confluence', 'atlassian', 'monday.com', 'asana', 'smartsheet', 'clickup'] },
    { key: 'mgmtconsult', label: 'Management and business consulting', cap: 'Business & Management Consulting', role: 'Business consultant',
      terms: ['management consultant', 'management consulting', 'business consultant', 'business consulting', 'strategy consultant', 'strategy consulting', 'business strategist', 'business advisor', 'consultant', 'consulting', 'advisor', 'adviser', 'advisory', 'strategist', 'subject matter expert', 'mckinsey', 'bain', 'boston consulting', 'bcg', 'deloitte', 'accenture', 'kpmg', 'pwc', 'ernst & young', 'big 4'] },
    { key: 'growth', label: 'Growth and business strategy', cap: 'Business & Management Consulting', role: 'Growth strategist',
      terms: ['growth', 'business growth', 'growth strategy', 'growth strategist', 'growth consultant', 'growth advisor', 'scaling', 'go-to-market', 'go to market', 'market entry', 'expansion', 'strategic initiatives', 'business strategy', 'corporate strategy', 'strategic planning'] },
    { key: 'board', label: 'Board and governance', cap: 'Board, Investors & M&A', role: 'Board member or advisor',
      terms: ['board member', 'board director', 'board of directors', 'member of the board', 'chairman', 'chairwoman', 'chairperson', 'chair of the board', 'trustee', 'non-executive director', 'non executive director', 'independent director', 'advisory board', 'board advisor', 'corporate governance', 'governance'] },
    { key: 'investor', label: 'Investors (VC, PE, angel)', cap: 'Board, Investors & M&A', role: 'Investor',
      terms: ['investor', 'angel investor', 'angel', 'venture capital', 'venture capitalist', 'venture partner', 'ventures', 'private equity', 'family office', 'limited partner', 'general partner', 'fund manager', 'portfolio manager', 'investment manager', 'investment banker', 'investment banking', 'capital partners', 'startup investor'],
      acr: ['VC', 'PE'] },
    { key: 'mna', label: 'M&A, corporate development and exits', cap: 'Board, Investors & M&A', role: 'M&A advisor',
      terms: ['m&a', 'mergers and acquisitions', 'mergers & acquisitions', 'mergers', 'acquisitions', 'corporate development', 'due diligence', 'exit planning', 'business broker', 'business brokerage', 'valuation', 'deal advisory', 'capital raising', 'fundraising advisor'] },
    { key: 'mecheng', label: 'Mechanical and design engineering', cap: 'Engineering (non-software)', role: 'Mechanical engineer',
      terms: ['mechanical engineer', 'mechanical engineering', 'mechanical design', 'design engineer', 'product design engineer', 'solidworks', 'autocad', 'cad', 'catia', 'creo', 'hvac', 'mechanical'] },
    { key: 'eleceng', label: 'Electrical and electronics engineering', cap: 'Engineering (non-software)', role: 'Electrical engineer',
      terms: ['electrical engineer', 'electrical engineering', 'electrical', 'electronics', 'power systems', 'pcb', 'circuit design', 'instrumentation', 'semiconductor'] },
    { key: 'civileng', label: 'Civil, structural and construction engineering', cap: 'Engineering (non-software)', role: 'Civil or construction engineer',
      terms: ['civil engineer', 'civil engineering', 'structural engineer', 'structural engineering', 'geotechnical', 'preconstruction', 'estimator', 'cost estimator', 'quantity surveyor', 'project engineer', 'site engineer', 'construction manager', 'superintendent'] },
    { key: 'proceng', label: 'Process, chemical and industrial engineering', cap: 'Engineering (non-software)', role: 'Process engineer',
      terms: ['process engineer', 'chemical engineer', 'chemical engineering', 'industrial engineer', 'industrial engineering', 'process technician', 'reliability engineer', 'maintenance engineer', 'maintenance manager', 'manufacturing engineer'] },
    { key: 'indauto', label: 'Industrial automation and robotics', cap: 'Engineering (non-software)', role: 'Controls or automation engineer',
      terms: ['plc', 'scada', 'controls engineer', 'control systems', 'industrial automation', 'robotics', 'robotic', 'mechatronics', 'dcs', 'hmi', 'rockwell', 'allen-bradley', 'siemens automation'] },
    { key: 'quality', label: 'Quality management (QMS, ISO 9001)', cap: 'Engineering (non-software)', role: 'Quality manager',
      terms: ['quality assurance', 'quality management', 'quality manager', 'quality analyst', 'quality specialist', 'quality control', 'quality engineer', 'qms', 'iso 9001', 'iso 13485', 'quality systems', 'gmp', 'regulatory affairs', 'capa', 'quality'] },
    { key: 'research', label: 'Research and science (R&D)', cap: 'Research & Science', role: 'Researcher or scientist',
      terms: ['researcher', 'research', 'research analyst', 'research scientist', 'research associate', 'research and development', 'r&d', 'scientist', 'phd', 'ph.d', 'postdoc', 'postdoctoral', 'laboratory', 'lab manager', 'biotech', 'biotechnology', 'biology', 'chemistry', 'chemist', 'physicist', 'clinical research', 'market research'] },
    { key: 'procure', label: 'Procurement, sourcing and vendor management', cap: 'Procurement & Vendor Management', role: 'Procurement or sourcing specialist',
      terms: ['procurement', 'purchasing', 'buyer', 'strategic sourcing', 'sourcing manager', 'sourcing', 'vendor management', 'vendor manager', 'supplier management', 'supplier relations', 'category manager', 'category management', 'contracting', 'contracts', 'spend management', 'coupa'] },
    { key: 'education', label: 'Education and academia', cap: 'Education', role: 'Educator',
      terms: ['education', 'educator', 'teacher', 'teaching', 'tutor', 'tutoring', 'professor', 'lecturer', 'faculty', 'dean', 'academic', 'university', 'college', 'school', 'academy', 'admissions', 'student affairs', 'career services', 'curriculum', 'edtech', 'k-12', 'higher education'] },
    { key: 'nonprofit', label: 'Nonprofit, community and faith', cap: 'Nonprofit & Community', role: 'Nonprofit leader',
      terms: ['nonprofit', 'non-profit', 'not-for-profit', 'ngo', 'foundation', 'philanthropy', 'philanthropic', 'charity', 'fundraising', 'grant writer', 'grants', 'grant', 'volunteer', 'community outreach', 'community development', 'ministry', 'pastor', 'church', 'chaplain', 'social impact', 'csr'] },
    { key: 'media', label: 'Media, entertainment and the arts', cap: 'Media & Entertainment', role: 'Media or entertainment professional',
      terms: ['media', 'journalist', 'journalism', 'reporter', 'publisher', 'publishing', 'podcast', 'podcaster', 'radio', 'television', 'tv', 'broadcast', 'broadcasting', 'entertainment', 'music', 'musician', 'artist', 'actor', 'actress', 'photographer', 'photography', 'festival', 'theatre', 'theater', 'studios', 'studio', 'author', 'host', 'screenwriter'] },
    { key: 'retail', label: 'Retail and consumer goods', cap: 'Retail, Hospitality & Consumer', role: 'Retail or consumer goods specialist',
      terms: ['retail', 'store manager', 'store', 'stores', 'merchandising', 'merchandiser', 'cpg', 'fmcg', 'consumer goods', 'consumer products', 'franchise', 'franchisee', 'franchisor', 'apparel', 'fashion', 'beauty', 'cosmetics'] },
    { key: 'hospitality', label: 'Hospitality, food and travel', cap: 'Retail, Hospitality & Consumer', role: 'Hospitality specialist',
      terms: ['hospitality', 'hotel', 'hotels', 'restaurant', 'restaurants', 'food and beverage', 'food & beverage', 'f&b', 'chef', 'catering', 'travel', 'tourism', 'guest experience', 'guest relations', 'resort', 'food', 'beverage', 'brewery', 'winery'] },
    { key: 'energy', label: 'Energy, utilities and sustainability', cap: 'Energy & Sustainability', role: 'Energy or sustainability specialist',
      terms: ['energy', 'oil and gas', 'oil & gas', 'utilities', 'utility', 'renewable', 'renewables', 'solar', 'wind energy', 'sustainability', 'esg', 'climate', 'carbon', 'decarbonization', 'clean energy', 'electric vehicle', 'ev charging', 'petroleum', 'power plant'] },
    { key: 'gov', label: 'Government, public sector and defense', cap: 'Government & Public Sector', role: 'Public sector specialist',
      terms: ['government', 'public sector', 'federal', 'state government', 'municipal', 'city of', 'county', 'public policy', 'policy', 'public affairs', 'government affairs', 'defense', 'defence', 'military', 'army', 'navy', 'air force', 'marine corps', 'veteran', 'commissioner', 'council member', 'govcon', 'govtech'] },
    { key: 'admin', label: 'Executive assistance and office administration', cap: 'Admin & Support', role: 'Executive or virtual assistant',
      terms: ['executive assistant', 'administrative assistant', 'administrative', 'office manager', 'office administrator', 'virtual assistant', 'personal assistant', 'receptionist', 'administrator', 'coordinator', 'clerk', 'secretary', 'data entry', 'chief of staff'] },
    { key: 'support', label: 'Customer support and contact center', cap: 'Admin & Support', role: 'Customer support specialist',
      terms: ['customer support', 'customer care', 'call center', 'contact center', 'client relations', 'member services', 'support representative', 'customer service representative', 'help center', 'support specialist'] },
  ];

  /* Words a person types to say what kind of person they want, not what skill. They narrow the ranking. */
  const ROLE_WORDS = {
    engineer: /\b(engineer|engineering)\b/i, developer: /\b(developer|programmer|engineer)\b/i, architect: /\barchitect/i,
    administrator: /\b(administrator|admin)\b/i, analyst: /\banalyst\b/i, consultant: /\b(consultant|consulting|advisor)\b/i,
    manager: /\b(manager|management|head|director|lead)\b/i, director: /\b(director|head|vp|vice president)\b/i,
    specialist: /\b(specialist|expert)\b/i, designer: /\bdesigner\b/i, technician: /\b(technician|tech)\b/i,
    coach: /\bcoach/i, recruiter: /\b(recruiter|recruiting|talent)\b/i, writer: /\b(writer|editor)\b/i,
    lead: /\b(lead|head|principal)\b/i, scientist: /\bscientist\b/i, tester: /\b(tester|testing|qa)\b/i,
    trainer: /\b(trainer|instructor)\b/i, accountant: /\b(accountant|cpa)\b/i,
  };
  const SENIOR_WORDS = /\b(senior|sr\.?|principal|lead|staff)\b/i;

  /* ---------- term matching ---------- */
  /* Zoho's Capability Areas picklist shortens the map's names to 25 characters, so areas compare on their first
     eight letters. */
  const capKey = (c) => String(c || '').toLowerCase().replace(/&|\band\b/g, '').replace(/[^a-z]/g, '').slice(0, 8);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  /* Word boundaries that also hold around ".net", "c#", "ci/cd" and "ai/ml": a term is bounded by anything that is
     not a letter or a digit. */
  const bounded = (body, flags) => new RegExp('(?<![A-Za-z0-9])(?:' + body + ')(?![A-Za-z0-9])', flags);
  const COMPILED = SKILLS.map((s) => {
    const terms = s.terms.slice().sort((a, b) => b.length - a.length);
    const parts = { cig: terms.length ? bounded(terms.map(esc).join('|'), 'gi') : null, csg: s.acr && s.acr.length ? bounded(s.acr.map(esc).join('|'), 'g') : null };
    /* Generic one-word terms ("security", "data", "software", "cloud", "operations") are weak on their own: they
       count only beside another signal from the same skill, or as the noun of the title ("Head of Data"). */
    const weak = new Set(['consultant', 'consulting', 'advisor', 'adviser', 'advisory', 'strategist', 'growth', 'governance', 'research', 'quality', 'sourcing', 'contracts', 'contracting', 'policy', 'federal', 'county', 'school', 'college', 'university', 'academy', 'grant', 'grants', 'foundation', 'media', 'music', 'entertainment', 'electrical', 'mechanical', 'implementation', 'deployment', 'rollout', 'expansion', 'scaling', 'energy', 'utility', 'utilities', 'travel', 'fashion', 'beauty', 'angel', 'ventures', 'acquisitions', 'mergers', 'store', 'stores', 'food', 'beverage', 'host', 'studio', 'studios', 'artist', 'administrator', 'administrative', 'coordinator', 'clerk', 'marketplace', 'crypto', 'unity', 'cad', 'electronics', 'robotics', 'carbon', 'climate', 'climate', 'franchise', 'tv', 'radio', 'film', 'festival', 'security', 'data', 'software', 'cloud', 'operations', 'infrastructure', 'testing', 'content', 'video', 'film', 'event', 'events', 'brand', 'branding', 'revenue', 'production', 'industrial', 'plant', 'delivery', 'distribution', 'health', 'medical', 'clinical', 'provider', 'patient', 'credit', 'investment', 'investments', 'bank', 'finance', 'creative', 'designer', 'website', 'websites', 'automation', 'integration', 'integrations', 'innovation', 'transformation', 'advisory', 'culture', 'adoption', 'chair', 'mentor', 'coach', 'coaching', 'lean', 'channel', 'partnership', 'partnerships', 'reporting', 'requirements', 'compliance', 'privacy', 'training', 'payroll', 'benefits', 'agile', 'scrum', 'safe', 'node', 'react', 'swift', 'epic', 'sage', 'infor', 'ifs', 'exchange', 'entra', 'threat', 'tester', 'architect', 'developer', 'auditor', 'audit', 'interim', 'fractional', 'outreach', 'prospecting', 'hiring', 'placement', 'staffing', 'counsel', 'legal', 'advocate', 'patent', 'educator', 'teacher', 'professor', 'faculty', 'lecturer', 'instructor', 'author', 'editor', 'writer', 'producer', 'commercials', 'documentary', 'construction', 'facilities', 'insurance', 'claims', 'broker', 'brokerage', 'shipping', 'freight', 'import', 'export', 'customs', 'procurement', 'purchasing', 'inventory', 'fulfillment', 'warehouse', 'logistics', 'courier', 'fleet', 'trucking', 'manufacturing', 'factory', 'assembly', 'fabrication', 'machining', 'tax', 'accounting', 'controller', 'oracle', 'database', 'sql', 'tableau crm', 'api', 'apis', 'rag', 'copilot', 'payments', 'lending', 'loan', 'mortgage', 'banking', 'banker', 'fintech', 'pharma', 'hospital', 'nurse', 'nursing', 'doctor', 'physician', 'dental', 'therapist', 'biotech', 'healthcare', 'health care', 'realtor', 'realty', 'real estate', 'analytics', 'dashboards', 'ux', 'ui', 'wan', 'lan', 'backup', 'cabling', 'routing', 'switching', 'wireless', 'wifi', 'wi-fi', 'telecom', 'telecommunications', 'voip', 'wordpress', 'shopify developer', 'cyber', 'consultant', 'networking', 'cisco', 'juniper', 'aruba', 'fortinet', 'palo alto', 'meraki', 'oracle', 'sap', 'salesforce', 'zoho', 'hubspot', 'odoo', 'workday', 'adp', 'servicenow', 'netsuite', 'microsoft teams', 'agentforce']);
    /* Vendor and platform names are weak too: an account manager at Cisco or Salesforce works for the vendor, so
       the name of the employer alone says little about what the person can deliver. In a title they count. */
    return { s, parts, weak };
  });
  const SKILL = new Map(SKILLS.map((s) => [s.key, s]));
  /* Generic title words that say little when the title also names something specific: "SAP Consultant" is an SAP
     person, not a management consultant; "Network Administrator" is not office administration. A skill reached only
     through these words is kept only when the title names nothing else. */
  const SOLO = new Set(['consultant', 'consulting', 'advisor', 'adviser', 'advisory', 'strategist', 'specialist', 'administrator', 'administrative', 'coordinator', 'governance', 'quality', 'research', 'growth', 'implementation', 'deployment', 'host', 'store', 'stores', 'sourcing', 'contracts', 'contracting', 'policy', 'expansion', 'scaling', 'professional services', 'it']);

  const VENDOR_TERMS = new Set(['cisco', 'juniper', 'aruba', 'fortinet', 'palo alto', 'meraki', 'oracle', 'sap', 'salesforce', 'zoho', 'hubspot', 'odoo', 'workday', 'adp', 'servicenow', 'netsuite', 'agentforce', 'sage', 'infor', 'ifs', 'epic', 'entra', 'copilot', 'tableau crm', 'wordpress', 'shopify developer', 'sql', 'database', 'react', 'node', 'swift', 'scrum', 'agile', 'payroll', 'tax', 'accounting', 'cabling', 'voip', 'wireless', 'backup', 'dashboards', 'analytics', 'staffing', 'recruit', 'placement']);
  /* Which skills a word can begin a term of. A term stands between characters that are neither letters nor digits, so its
     first run of letters and digits is always a whole word of the text, and a skill none of whose terms begins with one
     of the words of a text need not be looked for in it. Every skill was looked for in every text of six thousand
     people before, which took two and a half seconds each time the tab was first opened (Dec 26, 2026). */
  const WORD = /[A-Za-z0-9]+/g;
  const OPENS = new Map();
  const ANYWAY = [];
  COMPILED.forEach((c, i) => c.s.terms.concat(c.s.acr || []).forEach((t) => {
    const w = (String(t).match(WORD) || [])[0];
    if (!w) { ANYWAY.push(i); return; }
    const k = w.toLowerCase(); if (!OPENS.has(k)) OPENS.set(k, new Set()); OPENS.get(k).add(i);
  }));
  const skillsNear = (text) => {
    const near = new Set(ANYWAY);
    (text.match(WORD) || []).forEach((w) => { const l = OPENS.get(w.toLowerCase()); if (l) l.forEach((i) => near.add(i)); });
    return near;
  };
  const scanText = (text, src, out) => {
    if (!text) return;
    const near = skillsNear(text);
    if (!near.size) return;
    COMPILED.forEach(({ s, parts, weak }, i) => {
      if (!near.has(i)) return;
      const hits = [];
      if (parts.cig) { const re = parts.cig; re.lastIndex = 0; let m; while ((m = re.exec(text))) hits.push(m[0]); }
      if (parts.csg) { const re = parts.csg; re.lastIndex = 0; let m; while ((m = re.exec(text))) hits.push(m[0]); }
      if (!hits.length) return;
      /* In their own words a product or platform they name (Salesforce, SAP, Cisco) is a real claim, where in a company
         name it only says who employs them; generic words (security, data, cloud) stay weak everywhere. */
      const strong = hits.filter((h) => !weak.has(h.toLowerCase()) || ((src === 'heard' || src === 'resume') && VENDOR_TERMS.has(h.toLowerCase())));
      const prev = out.get(s.key) || { key: s.key, srcs: {}, terms: new Set(), strong: false };
      hits.forEach((h) => prev.terms.add(h.toLowerCase()));
      prev.srcs[src] = true;
      if (strong.length) prev.strong = true;
      if (src === 'title') prev.titleHits = (prev.titleHits || 0) + hits.length;
      out.set(s.key, prev);
    });
  };

  /* ---------- seniority and kind ---------- */
  const SEN = [
    ['owner', /\b(founder|co-?founder|owner|co-?owner|proprietor|managing partner|managing director|president|ceo|chief executive|principal consultant|sole proprietor|founding partner)\b/i],
    ['exec', /\b(chief [a-z]+ officer|c[a-z]o\b|cxo|evp|svp|executive vice president|senior vice president|vice president|\bvp\b|avp|general manager|country manager|partner\b)/i],
    ['director', /\b(director|head of|head,|\bhead\b)/i],
    ['manager', /\b(manager|lead\b|leader|supervisor|team lead|principal|architect)\b/i],
  ];
  const seniorityOf = (title) => {
    const t = String(title || '');
    if (/\b(student|intern|internship|trainee|aspiring|seeking|looking for|open to work|fresher|graduate assistant)\b/i.test(t)) return 'junior';
    if (/\b(retired|emeritus|former)\b/i.test(t)) return 'retired';
    for (const [k, re] of SEN) if (re.test(t)) return k;
    return t.trim() ? 'ic' : 'unknown';
  };
  const SEN_LABEL = { owner: 'Owner or partner', exec: 'Executive', director: 'Director', manager: 'Manager or lead', ic: 'Individual contributor', junior: 'Student or early career', retired: 'Retired', unknown: 'Title not known' };
  const isRecruiter = (t) => /\b(recruit|talent acquisition|sourcer|headhunter|executive search|staffing|bench sales|talent partner|talent advisor)/i.test(String(t || ''));
  const IGNORE_TITLE = /^(self[- ]employed|freelance|freelancer|independent|consultant|entrepreneur|business owner|owner|ceo|founder|co-?founder|--|n\/?a|na|-|\.|retired)$/i;

  /* ---------- three ways to narrow a search: function, seniority, industry (Hemang, Dec 4, 2026) ---------- */
  /* Function: what the person does, read from the skills their own title (or our notes) names. Domain skills
     (healthcare, banking …) say where they work rather than what they do, so most of them feed industry instead. */
  const FUNCTIONS = [
    ['exec', 'Founders and executives'], ['eng', 'Software and engineering'], ['it', 'IT and infrastructure'],
    ['security', 'Security and risk'], ['data', 'Data and AI'], ['platforms', 'ERP, CRM and integration'],
    ['product', 'Product, projects and delivery'], ['design', 'Design and UX'], ['sales', 'Sales and partnerships'],
    ['marketing', 'Marketing, media and content'], ['ops', 'Operations and supply chain'],
    ['finance', 'Finance, accounting and investing'], ['people', 'HR, recruiting and training'], ['legal', 'Legal'],
    ['consult', 'Consulting and advisory'], ['engineering', 'Engineering (non-software)'],
    ['research', 'Research and science'], ['education', 'Education'], ['clinical', 'Healthcare practice'],
    ['admin', 'Admin and support'],
  ];
  const FUNC_OF = {
    software: 'eng', mobile: 'eng', dotnet: 'eng', java: 'eng', python: 'eng', js: 'eng', php: 'eng', golang: 'eng', architect: 'eng', qa: 'eng', embedded: 'eng', gaming: 'eng', web3: 'eng', xr: 'eng',
    networking: 'it', sysadmin: 'it', itsupport: 'it', msp: 'it', itlead: 'it', m365: 'it', cloud: 'it', aws: 'it', azure: 'it', gcp: 'it', devops: 'it', itconsult: 'it',
    cyber: 'security', pentest: 'security', grc: 'security', ciso: 'security', privacy: 'security', iam: 'security', secops: 'security', risk: 'security',
    dataeng: 'data', bi: 'data', analytics: 'data', datasci: 'data', database: 'data', ai: 'data', fabric: 'data', excel: 'data',
    salesforce: 'platforms', dynamics: 'platforms', sap: 'platforms', oracle: 'platforms', odoo: 'platforms', zoho: 'platforms', hubspot: 'platforms', servicenow: 'platforms', erp: 'platforms', hcm: 'platforms', integration: 'platforms', rpa: 'platforms',
    pm: 'product', agile: 'product', ba: 'product', product: 'product', implement: 'product', atlassian: 'product',
    ux: 'design', graphic: 'design', webdesign: 'design',
    sales: 'sales', leadgen: 'sales', partner: 'sales', salescoach: 'sales', cs: 'sales', presales: 'sales', realestate: 'sales',
    marketing: 'marketing', seo: 'marketing', content: 'marketing', social: 'marketing', video: 'marketing', brand: 'marketing', events: 'marketing', media: 'marketing', ecommerce: 'marketing',
    ops: 'ops', lean: 'ops', logistics: 'ops', procure: 'ops', quality: 'ops', mfg: 'ops',
    accounting: 'finance', tax: 'finance', finance: 'finance', investor: 'finance', mna: 'finance', fs: 'finance',
    recruit: 'people', itstaff: 'people', hr: 'people', training: 'people',
    legal: 'legal',
    strategy: 'consult', mgmtconsult: 'consult', growth: 'consult', coach: 'consult', fractional: 'consult', change: 'consult',
    cto: 'exec', board: 'exec',
    mecheng: 'engineering', eleceng: 'engineering', civileng: 'engineering', proceng: 'engineering', indauto: 'engineering',
    research: 'research', education: 'education', health: 'clinical', admin: 'admin', support: 'admin',
  };
  /* From the title first; our notes, the capability map and their firm only when the title names nothing. Owners and
     executives are founders and executives whatever else they do. */
  const functionsOf = (skills, sen) => {
    const pick = (fn) => [...new Set(skills.filter(fn).map((k) => FUNC_OF[k.key]).filter(Boolean))];
    let out = pick((k) => k.title);
    if (!out.length) out = pick((k) => k.curated || k.map);
    if ((sen === 'owner' || sen === 'exec') && !out.includes('exec')) out.unshift('exec');
    return out;
  };
  /* Industry: where they work, from their company name (and what Zoho records about that company), with the domain
     words in their title as a second signal. A company name alone is a guess, so the page says so. */
  const INDUSTRIES = [
    ['tech', 'Technology and IT services'], ['prof', 'Consulting, staffing and professional services'],
    ['fin', 'Banking, insurance and finance'], ['health', 'Healthcare and life sciences'],
    ['mfg', 'Manufacturing and industrial'], ['logi', 'Logistics and transportation'],
    ['re', 'Real estate and construction'], ['retail', 'Retail, hospitality and consumer'],
    ['media', 'Media and entertainment'], ['edu', 'Education'], ['gov', 'Government and defense'],
    ['np', 'Nonprofit and community'], ['energy', 'Energy and utilities'],
    ['indep', 'Self-employed, between roles or not stated'],
  ];
  const IND_RE = {
    tech: /\b(software|technolog\w*|tech|systems|digital|cloud|data|ai|labs?|infotech|cyber\w*|computing|networks?|saas|apps?|analytics|automation|semiconductors?|telecom\w*|microsoft|google|amazon|oracle|salesforce|cisco|ibm|intel|dell|hp|meta|apple|nvidia|adobe|sap|servicenow|workday|cognizant|infosys|tcs|tata consultancy|wipro|hcl\w*|capgemini|tech mahindra|mphasis|ltimindtree|epam|globant|it services|infotech|i?t solutions)\b/i,
    prof: /\b(consult\w*|advisors?|advisory|associates|llp|cpa|cpas|accounting|staffing|recruit\w*|executive search|talent|law|legal|attorneys?|deloitte|accenture|kpmg|pwc|ernst|ey|mckinsey|bain|bcg|grant thornton|bdo|rsm|outsourcing|bpo)\b/i,
    fin: /\b(bank\w*|capital|financial|finance|insurance|wealth|invest\w*|fidelity|chase|jpmorgan|morgan stanley|goldman|wells fargo|citi\w*|credit union|lending|mortgage|asset management|equity|fund|funds|trust|payments?|fintech|securities|brokerage|actuarial)\b/i,
    health: /\b(health\w*|medical|hospitals?|clinic\w*|pharma\w*|bio\w*|dental|therapy|wellness|ganey|healthstream|care|nursing|diagnostics|life sciences)\b/i,
    mfg: /\b(manufactur\w*|industries|industrial|steel|plastics|chemicals?|automotive|motors|aerospace|machining|fabrication|packaging)\b/i,
    logi: /\b(logistics|freight|transport\w*|trucking|shipping|courier|supply chain|3pl|fleet|airlines?|aviation)\b/i,
    re: /\b(realty|real estate|properties|property|construction|builders|homes|contractors|architects|engineering group)\b/i,
    retail: /\b(retail|stores|restaurants?|hospitality|hotels?|foods?|beverages?|brands|apparel|fashion|beauty|franchis\w*|travel|resorts?|coffee|cafe|grocery|e-?commerce)\b/i,
    media: /\b(media|films?|pictures|productions|studios?|entertainment|music|press|publishing|news|broadcast\w*|festival|records|games|gaming)\b/i,
    edu: /\b(university|college|school|academy|institute|education\w*|learning|edtech|universidad)\b/i,
    gov: /\b(government|department|city of|county|state of|federal|army|navy|air force|defen[cs]e|ministry|commission|public sector)\b/i,
    np: /\b(foundation|association|council|society|church|ministries|nonprofit|non-profit|charity|chamber)\b/i,
    energy: /\b(energy|oil|gas|petroleum|solar|power|utilities|renewables?|electric)\b/i,
    indep: /^\s*(|self|self[- .]?employed\.?|myself|freelanc\w*|freelance\W+self[- ]?employed|confidential( company)?|retired|semi[- ]?retired|temporarily retired|none( at this time)?|n\/?a( \(at this time\))?|not specified|other|personal|private company|various( companies| contracts| organisations)?|several|independent( consultant| contractor)?|stealth( mode| startup| portfolio company)?|unemployed|open to work|between roles|career break|sabbatical|(actively )?seeking (a )?new opportunit\w*|seeking opportunities|selbstständig|фриланс)\s*$/i,
  };
  const IND_OF_SKILL = { health: 'health', fs: 'fin', investor: 'fin', mfg: 'mfg', logistics: 'logi', realestate: 're', civileng: 're', energy: 'energy', gov: 'gov', nonprofit: 'np', education: 'edu', media: 'media', video: 'media', retail: 'retail', hospitality: 'retail', ecommerce: 'retail', legal: 'prof', mgmtconsult: 'prof', recruit: 'prof', itstaff: 'prof', accounting: 'prof', msp: 'tech', itconsult: 'tech', software: 'tech', cloud: 'tech', cyber: 'tech', ai: 'tech', erp: 'tech', salesforce: 'tech', dataeng: 'tech' };
  const industriesOf = (p, skills) => {
    const out = new Set();
    if (p.ci && IND_RE[p.ci]) out.add(p.ci);
    const co = [p.company, p.coInd].filter(Boolean).join(' ');
    INDUSTRIES.forEach(([k]) => { if (k !== 'indep' && IND_RE[k].test(co)) out.add(k); });
    skills.forEach((k) => { if ((k.company || k.firm) && IND_OF_SKILL[k.key]) out.add(IND_OF_SKILL[k.key]); });
    if (out.size > 1) out.delete('indep');
    if (!out.size && !p.coInd && IND_RE.indep.test(p.company || '')) out.add('indep');
    if (!out.size) skills.forEach((k) => { if (k.title && IND_OF_SKILL[k.key] && !['legal', 'mgmtconsult', 'recruit', 'itstaff', 'accounting', 'software', 'cloud', 'cyber', 'ai', 'erp', 'salesforce', 'dataeng', 'msp', 'itconsult'].includes(k.key)) out.add(IND_OF_SKILL[k.key]); });
    return [...out];
  };

  const TYPE_SKILL = { IT_SERVICES: 'msp', MGMT_CONSULT: 'strategy', COACH: 'coach', ADVISOR_FIN: 'finance', ERP_CRM: 'erp', STAFFING: 'recruit', FRACTIONAL: 'fractional', AGENCY: 'marketing', SALES_BD: 'sales' };
  const TYPE_WORDS = { IT_SERVICES: 'IT services', MGMT_CONSULT: 'management consulting', COACH: 'business coaching', ADVISOR_FIN: 'finance, legal or M&A advice', ERP_CRM: 'ERP or CRM consulting', STAFFING: 'staffing and recruiting', FRACTIONAL: 'fractional executive', AGENCY: 'marketing agency', SALES_BD: 'sales and business development' };

  /* One person -> their skills. `p` carries position, company, and optionally curated text (`detail`, `caps` from
     the capability map, `gtype`/`gwhy`/`grefer` from the hand grading of Mack's and Shruti's networks). */
  const classify = (p) => {
    const found = new Map();
    const pos = String(p.position || '').trim();
    scanText(pos, 'title', found);
    scanText(String(p.company || ''), 'company', found);
    scanText([p.detail, p.gwhy, p.grefer].filter(Boolean).join(' . '), 'curated', found);
    /* What their firm offers, from the capability fields on their company's Zoho Account (the page passes it in). */
    scanText(String(p.firm || ''), 'firm', found);
    /* What their employer does, from web research on the company (dataset res_firms; resources.js passes the skill
       keys in). Used only where their Zoho Account says nothing, and never for a large employer, whose staff get the
       industry alone: an analyst at a bank is not a banking service we can offer. */
    (p.firmKeys || []).forEach((k) => {
      if (!SKILL.has(k)) return;
      const prev = found.get(k) || { key: k, srcs: {}, terms: new Set(), strong: false };
      prev.srcs.firm = true; prev.strong = true; prev.web = true;
      found.set(k, prev);
    });
    /* Their own words, from calls, their messages and what their company told us (resources.js heardOf). */
    scanText(String(p.heard || ''), 'heard', found);
    /* A TLS candidate's resume keywords: what they have done, so a platform they name counts as strongly as in their
       own words. */
    scanText(String(p.resume || ''), 'resume', found);
    /* Curated capability-map tags carry weight on their own: map each tag to the skills under that capability that
       the person's text already hints at, or to the capability's first skill when nothing narrower is known. */
    /* The hand grade of Mack's and Shruti's networks names a kind of partner for each connection; for an owner whose
       title names no skill it is the only sign of what their firm does. */
    /* LinkedIn exports (dataset res_li; resources.js passes skill keys, never text): a skill Mack endorsed them for,
       or one they named when describing their own work in a message or invitation note. */
    [['e', 'endorsed'], ['m', 'said']].forEach(([f, tag]) => ((p.li && p.li[f]) || []).forEach((k) => {
      if (!SKILL.has(k)) return;
      const prev = found.get(k) || { key: k, srcs: {}, terms: new Set(), strong: false };
      prev.srcs.curated = true; prev.strong = true; if (!prev.li) prev.li = tag;
      found.set(k, prev);
    }));
    const tk = TYPE_SKILL[String(p.gtype || '').toUpperCase()];
    if (tk && !found.has(tk)) found.set(tk, { key: tk, srcs: { curated: true }, terms: new Set([TYPE_WORDS[String(p.gtype).toUpperCase()]]), strong: true });
    const capTags = String(p.caps || '').split(';').map((x) => x.trim()).filter(Boolean);
    capTags.forEach((cap) => {
      const under = SKILLS.filter((s) => s.cap === cap);
      if (!under.length) return;
      /* Only the skills their own text hints at; the bare area is kept in `caps` and matches any skill under it,
         at a lower weight, in scorePerson. */
      const hinted = under.filter((s) => found.has(s.key));
      hinted.forEach((s) => {
        const prev = found.get(s.key) || { key: s.key, srcs: {}, terms: new Set(), strong: false };
        prev.srcs.map = true; prev.strong = true; prev.capTag = cap;
        found.set(s.key, prev);
      });
    });
    const specific = [...found.values()].some((f) => f.srcs.title && [...f.terms].some((t) => !SOLO.has(t)));
    if (specific) found.forEach((f, k) => { if (f.srcs.title && !f.srcs.map && !f.srcs.curated && !f.srcs.resume && !f.srcs.firm && [...f.terms].every((t) => SOLO.has(t))) found.delete(k); });
    const skills = [...found.values()].filter((f) => f.strong || f.srcs.map || f.srcs.title)
      .map((f) => ({ key: f.key, title: !!f.srcs.title, company: !!f.srcs.company, curated: !!(f.srcs.curated || f.srcs.resume), map: !!f.srcs.map, firm: !!f.srcs.firm, web: !!f.web, li: f.li || null, heard: !!f.srcs.heard, strong: !!f.strong, terms: [...f.terms].slice(0, 4) }));
    const fcaps = String(p.fcaps || '').split(';').map((x) => x.trim()).filter(Boolean);
    const sen = seniorityOf(pos);
    return { skills, caps: capTags, fcaps, sen, recruiter: isRecruiter(pos), vague: !pos || IGNORE_TITLE.test(pos), func: functionsOf(skills, sen), ind: industriesOf(p, skills) };
  };

  /* ---------- query ---------- */
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const allTerms = SKILLS.map((s) => ({ s, words: [s.label.toLowerCase(), (s.role || '').toLowerCase(), ...s.terms.map((t) => t.toLowerCase()), ...(s.acr || []).map((a) => a.toLowerCase())].filter(Boolean) }));

  /* The query becomes skills plus leftover words. A phrase in the query that is a skill's term picks that skill
     (longest phrase first, so "network security" is Cybersecurity, not Networking). Role words ("engineer") and
     seniority words ("senior") are kept apart as preferences. Whatever is left must appear in the person's text. */
  /* Forgiving input: common shorthand is expanded, a plural is read as its singular, and a word one letter off a
     known term (5+ letters, only one such term) is read as that term, so "netwrok engineers" still finds network
     engineers. Nothing is guessed beyond that. */
  const ABBR = { dev: 'developer', devs: 'developer', eng: 'engineer', engg: 'engineer', engr: 'engineer', mgr: 'manager', sde: 'software engineer', swe: 'software engineer', pm: 'project manager', pgm: 'program manager', sr: 'senior', jr: 'junior', mktg: 'marketing', acct: 'accounting', biz: 'business', js: 'javascript', ts: 'typescript', k8s: 'kubernetes', infra: 'infrastructure', sec: 'security', secops: 'security operations', recruiters: 'recruiter', hrbp: 'hr business partner', vc: 'venture capital', pe: 'private equity', ai: 'ai', 'ui/ux': 'ux', fe: 'frontend', be: 'backend' };
  const LEX = new Set();
  SKILLS.forEach((sk) => [sk.label, sk.role || '', ...sk.terms].forEach((t) => String(t).toLowerCase().split(/[^a-z0-9#+.&/-]+/).forEach((w) => { if (w.length >= 3) LEX.add(w); })));
  Object.keys(ROLE_WORDS).forEach((w) => LEX.add(w));
  const LEX5 = [...LEX].filter((w) => w.length >= 5 && /^[a-z]+$/.test(w));
  const lev1 = (a, b) => {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
    if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
    return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  };
  const fixWord = (w) => {
    if (ABBR[w]) return ABBR[w];
    if (w.length < 4 || !/^[a-z]+$/.test(w)) return w;
    for (const cut of [w.replace(/ies$/, 'y'), w.replace(/es$/, ''), w.replace(/s$/, '')]) if (cut !== w && cut.length >= 4 && LEX.has(cut) && !/ss$/.test(w)) return cut;
    if (LEX.has(w)) return w;
    if (w.length < 5) return w;
    const near = LEX5.filter((t) => lev1(w, t));
    return near.length === 1 ? near[0] : w;
  };
  const fixQuery = (q) => norm(q).split(' ').map(fixWord).join(' ');

  const parseQuery = (q0) => {
    const q = fixQuery(q0);
    let text = ' ' + norm(q).replace(/[^\p{L}\p{N}#+./& -]/gu, ' ') + ' ';
    const picked = new Map();
    const cands = [];
    allTerms.forEach(({ s, words }) => words.forEach((w) => { if (w.length >= 2) cands.push([w, s]); }));
    cands.sort((a, b) => b[0].length - a[0].length);
    /* Bare role words that some skill also lists ("developer", "architect", "tester") are read last: in
       "flutter developer" the skill is Flutter and "developer" only says what kind of person. */
    const phrases = [];
    [false, true].forEach((rolePass) => cands.forEach(([w, s]) => {
      if (Boolean(ROLE_WORDS[w]) !== rolePass) return;
      const re = new RegExp('(?<![a-z0-9])' + esc(w) + '(?![a-z0-9])', 'i');
      if (!re.test(text)) return;
      if (rolePass && picked.size) return;
      if (!picked.has(s.key)) picked.set(s.key, w);
      phrases.push(w);
      text = text.replace(re, ' ');
    }));
    const rest = text.split(/\s+/).filter(Boolean);
    const roles = norm(q).split(/\s+/).filter((w) => ROLE_WORDS[w] && !rest.includes(w));
    let senior = false;
    const words = [];
    rest.forEach((w) => {
      if (ROLE_WORDS[w]) roles.push(w);
      else if (/^(senior|sr|principal|staff|lead)$/.test(w)) senior = true;
      else if (!/^(a|an|the|for|of|and|or|in|with|who|can|do|someone|people|person|need|we|our|to|good|best|expert|experts)$/.test(w)) words.push(w);
    });
    /* "engineer" alone, or "developer" alone, still means something: map it to the skill that owns the word. */
    if (!picked.size && roles.length) {
      const owner = { developer: 'software', engineer: 'software', architect: 'architect', recruiter: 'recruit', designer: 'graphic', tester: 'qa', accountant: 'accounting', coach: 'coach', trainer: 'training', writer: 'content', scientist: 'datasci', administrator: 'sysadmin', technician: 'itsupport', analyst: 'ba' }[roles[0]];
      if (owner) picked.set(owner, roles[0]);
    }
    return { skills: [...picked.keys()], phrases, roles, senior, words, raw: norm(q) };
  };

  /* While typing: skills whose label, role or terms start with or contain what has been typed, best first. */
  const suggest = (q, counts, limit) => {
    const t = norm(q);
    if (t.length < 2) return [];
    const out = [];
    allTerms.forEach(({ s, words }) => {
      let best = 0; let via = null;
      words.forEach((w) => {
        let sc = 0;
        if (w === t) sc = 100; else if (w.startsWith(t)) sc = 80 - Math.min(30, w.length - t.length); else if (w.includes(' ' + t) || w.includes(t + ' ')) sc = 50; else if (t.length >= 4 && w.includes(t)) sc = 35;
        if (sc > best) { best = sc; via = w; }
      });
      if (best) out.push({ key: s.key, label: s.label, cap: s.cap, role: s.role, via, score: best + (counts && counts[s.key] ? Math.min(15, Math.log2(1 + counts[s.key]) * 2) : 0), n: counts ? counts[s.key] || 0 : null });
    });
    return out.sort((a, b) => b.score - a.score || (b.n || 0) - (a.n || 0)).slice(0, limit || 8);
  };

  /* A title that says the very thing asked for ranks first. Officer titles are written both ways, so each short
     form also matches its long form. */
  const ALIAS = { cfo: ['chief financial officer'], cto: ['chief technology officer', 'chief technical officer'], coo: ['chief operating officer'], cio: ['chief information officer'], ciso: ['chief information security officer'], cmo: ['chief marketing officer'], cro: ['chief revenue officer'], chro: ['chief human resources officer', 'chief people officer'], ceo: ['chief executive officer'], cpo: ['chief product officer'], cdo: ['chief data officer', 'chief digital officer'], vciso: ['virtual ciso', 'fractional ciso'], 'qa engineer': ['quality assurance engineer'], 'ux': ['user experience'], 'bi': ['business intelligence'] };
  const expandPhrases = (list) => { const out = []; (list || []).forEach((ph) => { out.push(ph); (ALIAS[ph] || []).forEach((a) => out.push(a)); Object.keys(ALIAS).forEach((k) => { if (ALIAS[k].includes(ph)) out.push(k); }); }); return out; };

  /* ---------- fit and ranking ---------- */
  /* How a person relates to the skill, read from where it was seen and how senior they are. */
  const FIT = {
    team: { label: 'Our team', rank: 0 },
    partner: { label: 'Partner who delivers it', rank: 1 },
    /* A screened candidate from the TLS Candidate Submissions folder (Hemang, Dec 9, 2026): their resume is on file,
       so they rank just after partners we already deliver with. */
    cand: { label: 'TLS candidate', rank: 1.5 },
    does: { label: 'Does this work', rank: 2 },
    leads: { label: 'Leads this work', rank: 3 },
    firm: { label: 'Their firm offers it', rank: 4 },
    sources: { label: 'Can source people for it', rank: 5 },
    knows: { label: 'Works in this field', rank: 6 },
  };
  const SUPPLIER_GROUPS = new Set(['Delivery partner', 'Platform provider / vendor', 'Advisor']);
  const CAND_GROUP = 'TLS candidate';
  /* How someone fits before any skill is matched: browsing, places and People like them use it. */
  const baseFit = (p) => (p.grp === 'Internal team' ? 'team' : p.grp === CAND_GROUP ? 'cand' : SUPPLIER_GROUPS.has(p.grp) ? 'partner' : 'knows');

  const fitFor = (p, c, sk) => {
    if (p.grp === 'Internal team') return 'team';
    /* A candidate's resume names what they do, so any skill seen in their role or resume makes them a candidate for it. */
    if (p.grp === CAND_GROUP) return 'cand';
    if (SUPPLIER_GROUPS.has(p.grp) && (sk.map || sk.curated)) return 'partner';
    if (sk.title) {
      if (c.sen === 'owner') return sk.company || sk.curated ? 'firm' : 'leads';
      if (c.sen === 'exec' || c.sen === 'director') return 'leads';
      return c.sen === 'junior' ? 'knows' : 'does';
    }
    /* A company name alone says what the employer does, not what this person can deliver, so it makes them
       someone who works in the field; only an owner of a managed-services firm, or our own notes, make it the firm. */
    if (sk.heard) return c.sen === 'owner' || c.sen === 'exec' ? 'firm' : 'does';
    if (sk.firm) return c.sen === 'owner' || c.sen === 'exec' ? 'firm' : 'knows';
    if (sk.curated || sk.map || (sk.company && sk.key === 'msp')) return c.sen === 'owner' || c.sen === 'exec' ? 'firm' : 'knows';
    return 'knows';
  };

  /* Score one person for a parsed query. Returns null when they do not match. */
  const scorePerson = (p, c, q) => {
    const reasons = [];
    let best = null;
    let matched = 0;
    q.skills.forEach((k) => {
      let sk = c.skills.find((x) => x.key === k) || c.skills.find((x) => (SKILL.get(x.key) || {}).parent === k);
      const sDef = SKILL.get(k);
      if (!sk && sDef && sDef.cap && (c.caps || []).includes(sDef.cap)) sk = { key: k, map: true, capOnly: true, terms: [] };
      /* Their firm's Zoho capability areas, for owners and executives, whose own title rarely says what the firm does. */
      if (!sk && sDef && sDef.cap && (c.sen === 'owner' || c.sen === 'exec') && (c.fcaps || []).some((fc) => capKey(fc) === capKey(sDef.cap))) sk = { key: k, firm: true, capOnly: true, terms: [] };
      if (!sk) return;
      matched += 1;
      /* A capability-map tag is worth what its Confidence says: confirmed by us, found by web research on their
         firm, or only inferred from a CRM title, which is no better than reading the title ourselves. */
      let sc = 0;
      if (sk.map) sc += (/^(Confirmed|Partly confirmed)$/.test(p.conf || '') ? 45 : /^Web research/.test(p.conf || '') ? 25 : 5) * (sk.capOnly ? 0.6 : 1);
      if (sk.title) sc += sk.strong ? 50 : 25;
      if (sk.curated && !sk.map) sc += 20;
      if (sk.company) sc += 15;
      if (sk.firm) sc += sk.capOnly ? 14 : 22;
      /* Said in their own words: stronger than a company name or our notes, short of a title that names it. */
      if (sk.heard) sc += sk.title ? 10 : 40;
      if (!best || sc > best.sc) best = { sk, sc };
    });
    /* Every skill asked for that the person has adds to the score, so "python data engineer" puts people with
       both first. */
    let sc = best ? best.sc + (matched - 1) * 30 : 0;
    const title = String(p.position || '').toLowerCase();
    if (best && expandPhrases(q.phrases).some((ph) => ph.length > 2 && new RegExp('(?<![a-z0-9])' + esc(ph) + '(?![a-z0-9])').test(title))) sc += 20;
    let fit = best ? fitFor(p, c, best.sk) : null;
    /* A recruiter is useful for any role-type search, even when their own title names no skill. */
    const recruiterFit = c.recruiter && q.skills.length && !q.skills.some((k) => ['recruit', 'itstaff', 'hr'].includes(k));
    if (!best && recruiterFit) {
      const tech = q.skills.some((k) => { const s = SKILL.get(k); return s && ['IT Infrastructure & Network', 'Security & Compliance', 'Cloud & DevOps', 'Custom Software', 'QA & Test Automation', 'Data & Analytics', 'Enterprise AI', 'ERP & CRM Platforms', 'Integration & Automation'].includes(s.cap); });
      const itRec = c.skills.some((x) => x.key === 'itstaff');
      if (!tech || !itRec) return null;
      sc = itRec ? 22 : 12; fit = 'sources';
    } else if (best && recruiterFit && fit !== 'team' && fit !== 'partner' && fit !== 'cand') fit = 'sources';
    const hay = [p.position, p.company, p.detail, p.gwhy, p.grefer].filter(Boolean).join(' ').toLowerCase();
    /* Where they are, or where their company is (Hemang, Dec 4, 2026: "if I search Mexico I get people from Mexico
       or people working in Mexico"), matched as whole words so a search for Mexico does not take New Mexico. */
    const place = [p.country, p.state].filter(Boolean).join(' | ').toLowerCase();
    const inPlace = (w) => Boolean(place) && place.split(' | ').some((x) => x === w || x.split(/\s+/).includes(w) && !(w === 'mexico' && x === 'new mexico'));
    if (q.words.length) {
      const all = q.words.every((w) => hay.includes(w) || (p.name || '').toLowerCase().includes(w) || inPlace(w) || (w.includes(' ') && place.includes(w)));
      if (!q.skills.length) { if (!all) return null; sc += 40; fit = fit || (c.recruiter ? 'sources' : 'knows'); reasons.push(q.words.some((w) => !hay.includes(w) && inPlace(w)) ? 'Located in ' + [p.state, p.country].filter(Boolean).join(', ') + (p.locSrc === 'hq' ? ' (company HQ)' : '') : 'Text match'); }
      else if (all) sc += 12;
    }
    if (!fit) return null;
    if (q.roles.length && q.roles.some((r) => ROLE_WORDS[r].test(p.position || ''))) sc += 14;
    if (q.senior && SENIOR_WORDS.test(p.position || '')) sc += 6;
    if (c.sen === 'junior') sc -= 18;
    if (c.sen === 'retired') sc -= 12;
    if (p.grp === 'Internal team') sc += 10;
    else if (SUPPLIER_GROUPS.has(p.grp)) sc += 12;
    /* A candidate's resume is our own reading of their work, so it counts like a confirmed note; one who has signed
       the candidate MNDA is ready to submit. A candidate with no resume on file matches only by name. */
    else if (p.grp === CAND_GROUP) sc += 10 + (p.mnda ? 4 : 0) - (p.flag ? 6 : 0);
    if (p.conf === 'Confirmed') sc += 10; else if (p.conf === 'Partly confirmed') sc += 5;
    if (p.zid) sc += 4;
    if (p.partner) sc += 8;
    if (p.mack && p.shruti) sc += 4;
    /* How easily we can reach them (Hemang, Dec 4, 2026): up to 30 points from what the team has actually done with
       them (resources.js warmthOf), so among people who fit equally the one we already talk to comes first, while a
       weak fit is never lifted above a strong one by warmth alone (a title match alone is worth 50). */
    if (p.warm) sc += Math.round(p.warm.score * 0.3); else if (p.calls || p.talked) sc += 6;
    /* Track record with us (resources.js trackOf): a deal they brought that we won, work delivered, a rating. A bad
       rating pushes them down rather than out, so the evidence stays visible. */
    if (p.track) sc += p.track.score;
    if (p.gfit === 'A') sc += 5; else if (p.gfit === 'B') sc += 2;
    return { sc, fit, sk: best ? best.sk : null, reasons };
  };

  /* Rank everyone. `people` are rows with a precomputed `c` (classify result). */
  const search = (people, query, opts) => {
    const q = typeof query === 'string' ? parseQuery(query) : query;
    if (!q.skills.length && !q.words.length) return { q, rows: [] };
    const rows = [];
    people.forEach((p) => {
      const r = scorePerson(p, p.c, q);
      if (r) rows.push({ p, ...r });
    });
    /* Score decides the order; how they fit only breaks ties. Sorting on fit first put every financial analyst
       above every CFO for "cfo", because a CFO reads as someone who leads the work rather than does it. */
    rows.sort((a, b) => b.sc - a.sc || FIT[a.fit].rank - FIT[b.fit].rank || String(a.p.name).localeCompare(String(b.p.name)));
    const limit = opts && opts.limit;
    return { q, rows: limit ? rows.slice(0, limit) : rows };
  };

  /* Why this person, in words, from what matched. */
  const whyOf = (r) => {
    const out = [];
    if (r.sk) {
      const s = SKILL.get(r.sk.key);
      if (r.sk.map) out.push('Capability map lists ' + (s.cap || s.label) + (r.p.conf ? ' (' + r.p.conf.toLowerCase() + ')' : ''));
      const cand = r.p.grp === CAND_GROUP;
      if (r.sk.title) out.push((cand ? 'Role on their resume says ' : 'Title says ') + r.sk.terms.slice(0, 2).map((t) => '“' + t + '”').join(', '));
      else if (r.sk.company) out.push('Company name points to ' + s.label.toLowerCase());
      if (r.sk.firm) out.push('Their firm offers ' + (r.sk.capOnly ? (s.cap || s.label) : s.label.toLowerCase()) + (r.sk.web ? ' (web research on the company' + (r.p.firmWhat ? ': ' + r.p.firmWhat : '') + ')' : ' (Zoho Account)'));
      if (r.sk.curated && !r.sk.map) out.push(r.sk.li === 'endorsed' ? 'Mack endorsed them for ' + s.label.toLowerCase() + ' on LinkedIn' : r.sk.li === 'said' ? 'They described ' + s.label.toLowerCase() + ' as their work in a LinkedIn message' : (cand ? 'Their resume lists ' : 'Our notes on them mention ') + s.label.toLowerCase());
      if (r.sk.heard) {
        const terms = r.sk.terms || [];
        const ev = (r.p.heardEv || []).find((x) => terms.some((t) => x.t.toLowerCase().includes(t)));
        if (ev) out.push('Heard from them' + (ev.src ? ' (' + ev.src + (ev.at ? ', ' + String(ev.at).slice(0, 10) : '') + ')' : '') + ': “' + (ev.t.length > 220 ? ev.t.slice(0, 219) + '…' : ev.t) + '”');
      }
    }
    if (r.fit === 'sources') out.push('Recruiter' + (r.p.c.skills.some((x) => x.key === 'itstaff') ? ' in IT staffing' : ''));
    return out.concat(r.reasons);
  };

  /* People like this one (Hemang, Dec 4, 2026): shared skills count most, then function, then industry, then the same
     seniority. Someone must share a skill, or both a function and an industry, to be listed; every row says what it
     shares. Pure, so the tests can pin it. */
  const similar = (people, target, opts) => {
    const tc = target.c;
    const tSk = new Set(tc.skills.map((k) => k.key));
    const tF = new Set(tc.func); const tI = new Set(tc.ind.filter((k) => k !== 'indep'));
    const rows = [];
    people.forEach((p) => {
      if (p === target) return;
      const c = p.c;
      const sk = c.skills.map((k) => k.key).filter((k) => tSk.has(k));
      const fn = c.func.filter((k) => tF.has(k));
      const ind = c.ind.filter((k) => tI.has(k));
      if (!sk.length && !(fn.length && ind.length)) return;
      const sen = c.sen === tc.sen && c.sen !== 'unknown';
      const sc = sk.length * 3 + fn.length * 2 + ind.length + (sen ? 1 : 0);
      const reasons = [];
      if (sk.length) reasons.push('Shares ' + sk.map((k) => SKILL.get(k).label).join(', '));
      if (ind.length) reasons.push('Same industry');
      if (sen) reasons.push('Same level: ' + (SEN_LABEL[c.sen] || c.sen));
      rows.push({ p, sc, sim: sc, fit: baseFit(p), sk: null, reasons });
    });
    rows.sort((a, b) => b.sim - a.sim || ((b.p.warm ? b.p.warm.score : 0) - (a.p.warm ? a.p.warm.score : 0)) || String(a.p.name).localeCompare(String(b.p.name)));
    const limit = opts && opts.limit;
    return limit ? rows.slice(0, limit) : rows;
  };

  const api = { baseFit, CAND_GROUP, similar, fixQuery, FUNCTIONS, INDUSTRIES, FUNC_OF, capKey, SKILLS, SKILL, FIT, SEN_LABEL, classify, parseQuery, suggest, search, scorePerson, whyOf, seniorityOf, isRecruiter };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CC_RES = api;
})(typeof window !== 'undefined' ? window : this);
