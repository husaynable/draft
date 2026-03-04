import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { PicksModel } from '../../server/routes/api/v1/picks';
import { lastValueFrom } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class PicksService {
  private http = inject(HttpClient);

  getGameweeks(): Promise<number[]> {
    return lastValueFrom(this.http.get<number[]>('/api/v1/gameweeks'));
  }

  getPicks(gameweek: number) {
    return lastValueFrom(
      this.http.get<PicksModel[]>('/api/v1/picks', {
        params: { gameweek: gameweek.toString() },
      }),
    );
  }
}
