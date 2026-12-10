import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UpdateBanner } from './update/update-banner';
import { BuildFooter } from './update/build-footer';

@Component({
  imports: [RouterOutlet, UpdateBanner, BuildFooter],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {}
