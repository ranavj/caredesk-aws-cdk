import { bootstrapApplication } from '@angular/platform-browser';
import { Amplify } from 'aws-amplify';
import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito';
import { sessionStorage } from 'aws-amplify/utils';
import { amplifyConfig } from './app/amplify-config';
import { appConfig } from './app/app.config';
import { App } from './app/app';

Amplify.configure(amplifyConfig);
// Tokens live in sessionStorage: closing the tab signs the user out (default is localStorage)
cognitoUserPoolsTokenProvider.setKeyValueStorage(sessionStorage);

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));