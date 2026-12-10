import { Component } from '@angular/core';
import { buildInfo } from '../build-info';

/** Shows which build is running, so a bug report can name the exact version. */
@Component({
  selector: 'app-build-footer',
  template: `<footer>Build {{ commit }} · {{ builtAt }}</footer>`,
  styles: `
    footer { padding: 1rem; text-align: center; font: 0.75rem system-ui, sans-serif; color: #595959; }
  `,
})
export class BuildFooter {
  protected readonly commit = buildInfo.commit;
  protected readonly builtAt = buildInfo.builtAt;
}
