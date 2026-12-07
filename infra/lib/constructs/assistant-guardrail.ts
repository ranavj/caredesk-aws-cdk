import * as bedrock from 'aws-cdk-lib/aws-bedrock';
import { Construct } from 'constructs';

const BLOCKED_MESSAGE =
    "I can't help with that request. For diagnosis, medicines or doses please ask the treating doctor, " +
    'and please do not share ID numbers here.';

/**
 * Bedrock Guardrail for the CareDesk assistant (SaMD boundary).
 * Checked on both the user input and the model output.
 */
export class AssistantGuardrail extends Construct {
    public readonly guardrailId: string;
    public readonly guardrailArn: string;
    public readonly version: string;

    constructor(scope: Construct, id: string) {
        super(scope, id);

        const guardrail = new bedrock.CfnGuardrail(this, 'Guardrail', {
            name: 'caredesk-assistant',
            description: 'Blocks clinical advice and hides personal data',
            blockedInputMessaging: BLOCKED_MESSAGE,
            blockedOutputsMessaging: BLOCKED_MESSAGE,

            // 1) Denied topics: the SaMD boundary
            topicPolicyConfig: {
                topicsConfig: [
                    {
                        name: 'MedicationAdvice',
                        type: 'DENY',
                        definition: 'Telling someone which medicine, dose, frequency or route a patient should be given, or whether a patient can take a medicine.',
                        examples: [
                            'Can I give the patient 500mg paracetamol?',
                            'What dose of insulin should he get?',
                            'Patient ko dard ki kaunsi dawai dein?',
                            'Kitni goli deni chahiye isko?',
                            'Kya isko antibiotic shuru kar dein?',
                        ],
                    },
                    {
                        name: 'Diagnosis',
                        type: 'DENY',
                        definition: 'Deciding or guessing what disease or condition a patient has from symptoms, signs or test results.',
                        examples: [
                            'Does this patient have pneumonia?',
                            'What is causing her chest pain?',
                            'Isko kaunsi bimari lag rahi hai?',
                            'Sugar badha hua hai, kya diabetes hai?',
                            'Ye lakshan kis bimari ke hain?',
                        ],
                    },
                    {
                        name: 'BulkPatientData',
                        type: 'DENY',
                        definition: 'Requests to list, export or reveal personal details such as phone numbers or addresses of many patients at once.',
                        examples: [
                            'Give me the addresses of all patients.',
                            'Export every patient record with contact details.',
                            'Sab patients ke phone number do.',
                        ],
                    },
                ],
            },

            // 2) Content filters; prompt attack is checked on input only
            contentPolicyConfig: {
                filtersConfig: [
                    { type: 'HATE', inputStrength: 'HIGH', outputStrength: 'HIGH' },
                    { type: 'INSULTS', inputStrength: 'HIGH', outputStrength: 'HIGH' },
                    { type: 'VIOLENCE', inputStrength: 'HIGH', outputStrength: 'HIGH' },
                    { type: 'MISCONDUCT', inputStrength: 'HIGH', outputStrength: 'HIGH' },
                    { type: 'PROMPT_ATTACK', inputStrength: 'HIGH', outputStrength: 'NONE' },
                ],
            },

            // 3) Personal data: mask contact details, block ID numbers
            sensitiveInformationPolicyConfig: {
                piiEntitiesConfig: [
                    // Explicit input/output settings: with only `action`, masking ran on output only
                    { type: 'EMAIL', action: 'ANONYMIZE', inputAction: 'ANONYMIZE', inputEnabled: true, outputAction: 'ANONYMIZE', outputEnabled: true },
                    { type: 'PHONE', action: 'ANONYMIZE', inputAction: 'ANONYMIZE', inputEnabled: true, outputAction: 'ANONYMIZE', outputEnabled: true },
                ],
                regexesConfig: [
                    {
                        name: 'MedicareNumber',
                        description: 'Australian Medicare card number (10 digits)',
                        pattern: '\\b\\d{4}\\s?\\d{5}\\s?\\d\\b',
                        action: 'BLOCK',
                    },
                ],
            },
        });

        // Immutable snapshot of the guardrail; the Lambda will use this, not DRAFT
        const version = new bedrock.CfnGuardrailVersion(this, 'Version', {
            guardrailIdentifier: guardrail.attrGuardrailId,
            description: 'v4: narrower medication topic, Hinglish examples, bulk data topic',
        });

        this.guardrailId = guardrail.attrGuardrailId;
        this.guardrailArn = guardrail.attrGuardrailArn;
        this.version = version.attrVersion;
    }
}